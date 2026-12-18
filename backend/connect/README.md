# OpenCOP Connect

Connect runs the network workers that receive data from configured sources and
forward it to the OpenCOP processing pipeline. It does not own the HTTP API for
creating or managing those sources.

## Runtime role

Each Connect instance gets an ID from
[`InstanceIdentity`](../sdk/src/main/java/com/opencop/core/sdk/helper/InstanceIdentity.java).
It then:

1. Reads enabled socket sources assigned to that instance from PostgreSQL.
2. Reconciles those rows with the connectors running in the current process.
3. Frames incoming TCP or UDP data according to the framing in the source's connection spec,
   or reassembles KLV units from an RTSP stream.
4. Publishes each complete payload to the
   `opencop.event.external.raw` Kafka topic with `opencop-source-id` and
   `opencop-object-id` headers.
5. Records worker health and source runtime status in PostgreSQL.
6. Receives outbound payloads from its instance-specific Redis channel and
   writes them to the matching connector.

The wiring for these steps is in
[`AppConfig`](src/main/java/com/opencop/api/connect/technical/spring/endpoint/AppConfig.java).
The desired-state loop is implemented by
[`DesiredOwnershipReconciler`](src/main/java/com/opencop/api/connect/business/reconciliation/DesiredOwnershipReconciler.java),
and inbound publication is implemented by
[`RawBytesEventHandler`](src/main/java/com/opencop/api/connect/business/usecase/event/RawBytesEventHandler.java).

Connect exposes `/actuator/health`. Its
[`SecurityFilterChain`](src/main/java/com/opencop/api/connect/technical/spring/endpoint/AppConfig.java)
denies other HTTP requests.

## How Connect learns of changes

Connect polls PostgreSQL on two schedules. It rereads its desired state every
`opencop.connect.reconciliation.interval` (10 seconds by default). It sweeps for
due connection tasks every `opencop.connect.tasks.sweep-interval` (30 seconds by
default).

Two PostgreSQL notifications let it act sooner. Each goes out once the change
it announces has committed. A notification sent inside the change's transaction
is held by PostgreSQL until that transaction commits, and dropped if it rolls
back. One sent after the commit goes out at once. A lost notification only
delays the change until the next poll.

| | Reconcile nudge | Task wake-up |
| --- | --- | --- |
| Channel | [`SocketReconciliationNudge`](../sdk/src/main/java/com/opencop/core/sdk/model/nudge/SocketReconciliationNudge.java) | [`ConnectionTaskWakeup`](../sdk/src/main/java/com/opencop/core/sdk/model/nudge/ConnectionTaskWakeup.java) |
| Sent by | Core, when it changes what a Connect instance should run: a connection started, stopped, changed, restarted, reassigned or deleted. Also every write to an extension's records on a connection, whether from a Core extension operation or a Connect task. | The task dispatcher, whenever a connection task is stored: by a Core extension operation, by the Processor for a mapped record, or by an on-connect action on Connect. |
| Carries | For a record write, the extension whose records changed. | The connection's source id. |
| What Connect does | Every instance reconciles the connections it owns, at most once a second. A record write triggers this only when an on-connect action reads that extension's records, and those actions run again. | The instance running that connection claims its due tasks at once. Other instances ignore the wake-up. |

[`PostgresNudgeListener`](src/main/java/com/opencop/api/connect/technical/gateway/postgres/PostgresNudgeListener.java)
receives both. Which reconcile nudges warrant a reconcile is decided by
[`ReconciliationNudgesUsecase`](src/main/java/com/opencop/api/connect/business/usecase/reconciliation/ReconciliationNudgesUsecase.java).
A reconcile reads a connection's records only for the extensions its actions
read, so a write to any other extension cannot change what runs.

## Supported sources

[`ConnectorRegistry`](src/main/java/com/opencop/api/connect/technical/gateway/socket/ConnectorRegistry.java)
selects a connector for these implemented transport and security combinations:

| Transport | Security | Implementation |
| --- | --- | --- |
| TCP | None | [`TcpConnectorFactory`](src/main/java/com/opencop/api/connect/technical/gateway/socket/factory/tcp/TcpConnectorFactory.java) |
| TCP | mTLS | [`TcpConnectorFactory`](src/main/java/com/opencop/api/connect/technical/gateway/socket/factory/tcp/TcpConnectorFactory.java) |
| UDP | None | [`UdpConnectorFactory`](src/main/java/com/opencop/api/connect/technical/gateway/socket/factory/udp/UdpConnectorFactory.java) |
| RTSP or RTSPS carrying KLV | None | [`RtspKlvConnectorFactory`](src/main/java/com/opencop/api/connect/technical/gateway/socket/factory/rtsp/RtspKlvConnectorFactory.java) |

The SDK can represent TLS-only and DTLS settings, but Connect has no connector
factory for either combination. `ConnectorRegistry` rejects a source when no
factory supports its transport and security settings.

Each connector factory builds whatever framing its transport needs from the
connection spec. TCP factories use the delimiter, binary length-prefix, or
pass-through mode selected by the spec's framing;
[`TcpFramingResolver`](src/main/java/com/opencop/api/connect/technical/gateway/resolver/TcpFramingResolver.java)
contains the exact mapping and enforces the configured maximum message size
where applicable. UDP delivers each datagram whole as one message, and RTSP
sources use their own KLV packet reassembly.

For mTLS, Connect loads PKCS#12 client and trust material
through the SDK's
[`ConnectionStore`](../sdk/src/main/java/com/opencop/core/sdk/ports/gateway/secrets/ConnectionStore.java).
[`MtlsTcpSessions`](src/main/java/com/opencop/api/connect/technical/gateway/socket/factory/tcp/MtlsTcpSessions.java)
performs the TLS handshake, applies configured protocol and cipher restrictions,
and checks the hostname when the source enables that option.

## External dependencies

A running service uses:

- PostgreSQL for desired source ownership, worker health, restart epochs, and
  runtime observations. The datasource keys are under
  `spring.datasource` in
  [`application.yml`](src/main/resources/application.yml).
- Kafka or Azure Event Hubs for raw payload publication. Select the provider
  and its settings with `opencop.messaging-broker.provider` and
  `opencop.messaging-broker.properties`, as defined by the SDK's
  [`LocalProviderProperties`](../sdk/src/main/java/com/opencop/core/sdk/technical/gateway/broker/kafka/properties/LocalProviderProperties.java)
  and
  [`AzureProviderProperties`](../sdk/src/main/java/com/opencop/core/sdk/technical/gateway/broker/kafka/properties/AzureProviderProperties.java).
- Redis for instance-specific outbound push messages. Connection settings use
  the `spring.data.redis` keys in
  [`application.yml`](src/main/resources/application.yml).
- Vault KV v2 for mTLS key-store references. Configure
  `opencop.secrets.vault.provider=kv` plus `addr`, `mount`, and `token-file`;
  these values are bound by
  [`VaultSecretsProperties`](../sdk/src/main/java/com/opencop/core/sdk/technical/gateway/secrets/vault/kv/VaultSecretsProperties.java).
- Blob storage for the files connection tasks keep, under the same
  `opencop.blob` keys as Core's, in
  [`application.yml`](src/main/resources/application.yml).
- Local disk under `java.io.tmpdir` for files a connection task spools while it
  works on them; an integration's documentation says how large they get.
- The remote TCP, UDP, or RTSP sources assigned to this Connect instance.

## Connect settings

The checked-in defaults live in
[`application.yml`](src/main/resources/application.yml). Most `opencop.connect`
settings bind to
[`ConnectProperties`](src/main/java/com/opencop/api/connect/technical/config/ConnectProperties.java).
They cover:

- reconciliation timing and recovery backoff;
- periodic full source restarts;
- runtime-status expiry;
- behavior during PostgreSQL desired-state outages;
- PostgreSQL notification-listener pool and shutdown timing;
- TCP read timeout, keepalive, and message-size limits;
- RTSP connection, read, transport, and first-KLV timeouts;
- how long an integration's on-connect action may run (`opencop.connect.behavior`); and
- connection tasks (`opencop.connect.tasks`): the sweep interval, an attempt's
  time limit, attempts and backoff, how many run at once per connection and per
  instance, the claim margin, and the send timeout, each described where it is
  set in `application.yml`. Connect does not start with a value tasks cannot run
  with.

`opencop.connection-extensions.records.max-per-extension` and
`max-document-bytes` limit what one extension stores on one connection. Connect
reads them as Core does, since connection tasks write those records too: set
them to the same values on both, or tasks keep the old limit while requests
use the new one.

Each line Connect logs while a connection task runs, the integration's own
lines included, starts with `connection=<source id> task=<task id>`, so a
warning can be traced to the connection and task it came from.

The separate `opencop.connect.nudge.enabled` switch controls the PostgreSQL
notification-listener bean directly in
[`AppConfig`](src/main/java/com/opencop/api/connect/technical/spring/endpoint/AppConfig.java).

Set `OPENCOP_INSTANCE_ID` when a stable explicit worker ID is needed. Otherwise,
[`InstanceIdentity`](../sdk/src/main/java/com/opencop/core/sdk/helper/InstanceIdentity.java)
uses the container hostname in Docker or creates a process-local ID.

A Connect instance that stops hands its running connection tasks back as it
stops, within 10 seconds; one killed instead leaves them claimed until an
instance with the same ID starts, which hands them back at once, or until their
claims run out: twice `opencop.connect.tasks.time-limit` plus
`opencop.connect.tasks.claim-margin`, 31 minutes by default. Docker kills a
container that has not stopped within its stop grace, 10 seconds by default, so
give Connect a longer one, such as 30 seconds. In Docker the ID comes from the
container, so a recreated container gets a new one. Where only one process ever
runs at a time, as with one Compose replica, a fixed `OPENCOP_INSTANCE_ID` lets
its replacement hand them back at once. Never share one ID between instances
that run at the same time, such as during a rolling update: the second would
hand back the first one's running tasks.

## Build and test

The module compiles for Java 25, as configured by
[`opencop-parent/pom.xml`](../opencop-parent/pom.xml). Use the repository Maven
wrapper from this directory:

```bash
../mvnw test
```

Run the focused TCP component suite, including its real localhost TCP and mTLS
peers, with:

```bash
../mvnw -Dskip.unit.tests=true -Dit.test=TcpComponentIT verify
```

The broader component-test conventions are documented in the
[`component/support` guide](src/test/java/com/opencop/api/connect/component/support/README.md).
