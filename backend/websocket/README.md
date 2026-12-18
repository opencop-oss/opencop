# OpenCOP WebSocket

The WebSocket service delivers live events, cached event replay, historical
results, and notifications to authenticated OpenCOP users. It uses a raw
WebSocket endpoint and binary OCMP Protobuf frames.

## Endpoint and framing

[`WebSocketConfig`](src/main/java/com/opencop/websocket/technical/spring/config/WebSocketConfig.java)
registers the endpoint at `/ws`. The endpoint accepts the origins listed in
`websocket.allowed-origins`; its checked-in default is
`http://localhost:3000,http://localhost:8086`.

Each application frame is a serialized
[`SocketMessage`](../sdk/src/main/resources/opencop/core/proto/websocket/message.proto).
The schema defines:

- a frame type;
- a destination string;
- string headers;
- a byte payload; and
- a `compressed` flag.

When the server sets `compressed=true`, the payload bytes are gzip-compressed
by
[`OCMPMessagingTemplate`](src/main/java/com/opencop/websocket/technical/spring/websocket/OCMPMessagingTemplate.java).

## Authentication

The handshake uses the authenticated Spring Session created by the OpenCOP
login flow. The client sends the `OPENCOP_BFF` session cookie, and the service
loads that session from Redis using the settings in
[`application.yml`](src/main/resources/application.yml).

[`SessionSecurityContextInterceptor`](src/main/java/com/opencop/websocket/technical/spring/security/interceptor/SessionSecurityContextInterceptor.java)
rejects the handshake when the session, security context, or authenticated
principal is missing, when the login is past its absolute lifetime, when the
account is missing or inactive or its session generation is stale, and when the
account lookup fails. A rejected handshake reaches the browser as a failed
connection, without a reason. It passes the existing principal to
[`PrincipalHandshakeHandler`](src/main/java/com/opencop/websocket/technical/spring/websocket/PrincipalHandshakeHandler.java);
the WebSocket service does not perform a separate token-validation flow.

The `opencop.dev.mode` setting creates a local test principal when no session
is present. This mode bypasses normal authentication and is not suitable for a
deployed service.

## Client control frames

[`OCMPWebSocketHandler`](src/main/java/com/opencop/websocket/technical/spring/websocket/OCMPWebSocketHandler.java)
implements these client frame types:

| Type | Behavior |
| --- | --- |
| `SUBSCRIBE` | Adds one exact supported destination. Duplicate subscriptions are no-ops. |
| `UNSUBSCRIBE` | Removes one exact supported destination. Unsubscribing from an inactive destination is a no-op. |
| `HEARTBEAT` | Renews the session's OCMP heartbeat deadline. |
| `SEND` | Is rejected with `SEND_NOT_SUPPORTED`; clients cannot publish application data through this endpoint. |
| `CONNECT`, `ERROR`, `UNKNOWN`, or an unrecognized type | Is rejected with `UNSUPPORTED_FRAME_TYPE`; authentication occurs during the WebSocket handshake. |

`SUBSCRIBE` and `UNSUBSCRIBE` accept only:

- `/user/queue/history`;
- `/user/queue/messages`;
- `/user/queue/notification`; and
- `/topic/queue/event/{uuid}` or `/topic/watchbox/{uuid}`, where `{uuid}` is the canonical lowercase,
  hyphenated representation returned by `UUID.toString()`.

Both frame types require empty headers and payload and `compressed=false`.
`HEARTBEAT` additionally requires an empty destination. Any unused known field
produces `INVALID_FRAME`. `/user/queue/event/init`, `/user/queue/errors`, broad
`/user/**` or `/topic/**` prefixes, and noncanonical event UUIDs are not part of
the protocol.

## Protocol errors and limits

Recoverable protocol rejections are sent directly to the socket that submitted
the invalid operation. They are binary `SocketMessage` frames with:

- type `ERROR` (`6`);
- an empty top-level destination and `compressed=false`;
- `code` and server-derived `operation` headers;
- an optional `rejected-destination` header for bounded destination failures or
  denied subscriptions; and
- a fixed generic reason in the payload.

Protocol errors do not use or require an error subscription. In particular,
the server does not emit the former `SEND / /user/queue/errors` envelope.
The server can also end a subscription on its own initiative. It then sends the
same envelope with operation `SUBSCRIBE` and the ended topic in
`rejected-destination`, and the socket is no longer subscribed to that topic.
The `code` tells the client what to do:

- `SUBSCRIPTION_REVOKED`: the subscriber lost access, as Watchbox
  re-authorization finds. Subscribing again is refused until its access
  changes.
- `SUBSCRIPTION_FAILED`: the server could not read or encode what the
  subscription starts with, an event topic's Object Group Snapshot, or the
  socket's queue of snapshots and changes was full (see
  [Object Group Snapshot](#object-group-snapshot)). Nothing else arrives on the
  topic, its objects included, until the client subscribes again. The client
  must send SUBSCRIBE again after a delay, longer after each failure in a row.
  Each topic is ended on its own, so several can arrive together. A send that
  fails, or a cached replay that cannot be read, closes the socket instead (see
  [Connection closes](#connection-closes)).

Neither is a client protocol violation, and neither consumes the socket's
violation budget.

Malformed binary Protobuf closes the socket with `BAD_DATA`. Text application
messages within the configured size bound produce `UNSUPPORTED_MESSAGE_TYPE`.
The complete inbound application-message limit is configured by
`websocket.max-inbound-message-size` and defaults to `64KB` (65,536 bytes). A
message above that limit closes only the offending socket with status `1009`
and does not count as a protocol violation.

The setting accepts explicit-unit values from `1KB` through `2147483647B`,
inclusively. Values above the `64KB` default are expert-only transport
configuration: the WebSocket container may retain a complete text or
fragmented binary message up to this limit for each active socket before the
application handler runs. Raise it only after assessing available heap,
expected connection concurrency, and the largest legitimate client message;
an unnecessarily large value increases service-wide memory-exhaustion risk.

| Property | Environment variable | Default | Accepted values | Lifecycle and invalid values |
| --- | --- | --- | --- | --- |
| `websocket.max-inbound-message-size` | `WEBSOCKET_MAX_INBOUND_MESSAGE_SIZE` | `64KB` | Explicit-unit Spring `DataSize` from `1KB` through `2147483647B`, inclusively; values above `64KB` are expert-only. | Startup-only and immutable; invalid values prevent startup; restart to change. |
| `websocket.protocol-violation-limit` | `WEBSOCKET_PROTOCOL_VIOLATION_LIMIT` | `10` | Integer from `1` through `10,000`, inclusively. | Startup-only and immutable; invalid values prevent startup; restart to change. |
| `websocket.protocol-violation-window` | `WEBSOCKET_PROTOCOL_VIOLATION_WINDOW` | `60s` | Explicit-unit Spring duration from `1s` through `1h`, inclusively; bare numbers are invalid. | Startup-only and immutable; invalid values prevent startup; restart to change. |

Protocol violations are tracked independently per socket. The checked-in
defaults allow nine recoverable violations in a rolling 60-second window. The
tenth sends no binary error and closes that socket with exact status and reason
`1008 / Protocol limit exceeded`. Reconnecting starts with an empty violation
history; neither close invalidates the authenticated account or another socket
for the same user.

A subscription the server denies counts against that same budget. Denials draw
down the one per-socket allowance shared with every other recoverable
rejection, so repeated attempts to subscribe to topics the user cannot read
close the socket on the same code and reason as any other violation. Below the
threshold a denial still returns `SUBSCRIBE_DENIED` with its
`rejected-destination` header, so a compliant client can correlate the failed
operation as before. Valid operations neither increment nor reset the counter.

## Server destinations

Normal event and user delivery requires a subscription. The retained handlers
use:

| Destination | Content and source |
| --- | --- |
| `/topic/queue/event/{uuid}` | Live and cached feature events, the topic's Object Group Snapshot, and its Object Group changes. [`RealTimeEventsListener`](src/main/java/com/opencop/websocket/technical/spring/listener/RealTimeEventsListener.java) publishes live updates, and [`WebSocketEventListener`](src/main/java/com/opencop/websocket/technical/gateway/websocket/WebSocketEventListener.java) hands each subscription to the topic's subscribers. [`ObjectGroupSnapshotSubscriber`](src/main/java/com/opencop/websocket/technical/endpoint/objectgroup/ObjectGroupSnapshotSubscriber.java) queues the snapshot, then the cached replay runs. |
| `/topic/watchbox/{uuid}` | Committed Watchbox transition alerts delivered through the transactional outbox and Redis alert channel. |
| `/user/queue/messages` | Start and finish commands around cached replay, produced by [`RetrieveAllEventsHandler`](src/main/java/com/opencop/websocket/business/usecase/event/RetrieveAllEventsHandler.java): UTF-8 JSON `{"source": "<topic uuid>", "state": "STARTING"}`, then the same with `"FINISHED"`, without headers. A socket receives them only if it subscribed here before subscribing to the topic. |
| `/user/queue/notification` | User notifications produced by [`UserNotificationHandler`](src/main/java/com/opencop/websocket/business/usecase/notification/UserNotificationHandler.java). |
| `/user/queue/history` | Historical job status and chunk data produced by [`UserHistoryEventHandler`](src/main/java/com/opencop/websocket/business/usecase/history/UserHistoryEventHandler.java) and [`UserHistoryChunkSender`](src/main/java/com/opencop/websocket/business/usecase/history/UserHistoryChunkSender.java). |

Every frame the server sends on `/topic/queue/event/{uuid}` names its type in an
`event-type` header, so a client reads the header instead of inferring the type
from the payload:

| `event-type` | Payload |
| --- | --- |
| `objects` | A `SocketMessage.MultiPayload` batch of the source's objects, live or from the cached replay. |
| `object-groups.snapshot` | An [`ObjectGroupsSnapshot`](../sdk/src/main/resources/opencop/core/proto/objectgroup/v1/object_group.proto): the source's Object Groups and their Memberships as of one Object Group Revision. |
| `object-groups.changes` | An [`ObjectGroupsChanges`](../sdk/src/main/resources/opencop/core/proto/objectgroup/v1/object_group.proto): the operations one committed change to the source's Object Groups made, with the Object Group Revision it produced. |

Every frame also names the version of its type's payload schema in an
`event-version` header, today `1` for every type. A change an older client can
ignore, such as a new protobuf field, keeps the version. A change it would
misread raises it, and the Object Group messages of a new version get a protobuf
package of their own beside `objectgroup.v1`, so both can be served while
clients move over.

A frame without these headers comes from a server older than them, and is an
`objects` batch at version 1. A client should ignore frames whose `event-type`
or `event-version` it doesn't recognize. Object Group payloads never use
protobuf field number 1, so a client that ignores the headers decodes them as an
empty object batch.

Live object batches follow no order relative to each other, to the cached
replay, or to Object Group frames. Object Group frames carry no objects, and
object frames carry no groups.

### Object Group Snapshot

Subscribing to `/topic/queue/event/{uuid}` also sends the subscribing socket,
and only it, the topic's `object-groups.snapshot`. A source without groups gets
an empty snapshot at its current revision: 0 until a change is recorded, and
higher afterwards, as for a source whose groups were all deleted. A layer gets
an empty snapshot at revision 0 and never gets `object-groups.changes`: Object
Groups belong to sources. The snapshot arrives independently of the cached
replay, before, between or after its frames.

Each socket has its own lane: the snapshots it asked for and the changes of the
topics it follows are read and sent one at a time, in order. A slow socket, or
one that subscribes over and over, holds up only its own lane. A subscribe while
that socket's snapshot of the topic still waits to start, as after a quick
UNSUBSCRIBE and SUBSCRIBE, adds no other one, since the waiting snapshot reads
the state when its turn comes. Once it has started, a new subscribe queues
another, so a subscription can receive two snapshots, each replacing what the
client holds. A snapshot whose socket left the topic before its turn is not
sent. A lane holds at most 1,000 snapshots and changes, across all of the
socket's topics. A frame it refuses ends that frame's topic with
`SUBSCRIPTION_FAILED`, as a snapshot that cannot be read does; the socket's
other topics continue.

A snapshot that cannot be read or encoded ends the subscription with `SUBSCRIPTION_FAILED`
(see [Protocol errors and limits](#protocol-errors-and-limits)), since a client
without its snapshot would ignore every change. The topic's objects stop with
it, so the client must subscribe again for a fresh snapshot.

- `revision`: the source's Object Group Revision the snapshot reflects. The
  revision rises by one with every transaction in which the processor changes
  the source's groups or memberships, including changes no client sees. One
  transaction can fold many upstream changes together. A group an integration
  creates, renames or deletes through Core raises it when the processor handles
  Core's record, shortly after Core commits. A snapshot reads Core's committed
  groups directly, so it can already show such a change at the older revision;
  the changes frame that follows restates it, which is harmless to apply again.
  Two snapshots at the same revision can therefore differ.
- `groups`: every group of the source that isn't deleted, in the server's key
  order, which may differ from a client's sort order, with
  its id, key, name, `locked` flag and state. A group is
  `OBJECT_GROUP_STATE_RETIRED` while its upstream reports it gone; it then has
  no members, and it comes back as the same group, with the same id.
- `memberships`: per group key, the group's `members`, each naming one object
  by its `object_id`. Only groups listed in `groups` appear, and a group without
  members has no entry. An object can belong to several groups, and may not have
  arrived on the topic yet. Each member is a message rather than a bare id, so it
  can gain fields about its Membership without a new version; a client ignores
  member fields it does not know.
- `part` and `last`: the first part (`part` 0) replaces everything the client
  holds of the source's groups, and the part with `last` set completes it.
  Today every snapshot is a single part, both first and last; a client should
  still accept several.

A snapshot that encodes to more than 64 KiB arrives gzip-compressed, with the
frame's `compressed` flag set. First-load pages are compressed when they hold
more than 1,000 objects, and live object batches never are. A socket may have at
most 1 MB of frames waiting behind a write in progress, and a write may take at
most 10 seconds; exceeding either closes the socket with `4500`. One compressed
snapshot frame of 30,000 Memberships of objects with UUID ids is tested to fit;
the estimate is about 48,000, more for shorter ids. First-load pages queued
alongside it count toward the same buffer, so a snapshot near that size can
still close the session.

### Object Group changes

Each committed change to the source's Object Groups and Memberships reaches
every socket subscribed to the topic as one `object-groups.changes` frame, in
the order the websocket received it, which is revision order unless one was
lost. A socket's snapshots and changes are sent from its own lane, so it
receives them in the order they were taken.
A changes frame that encodes to more than 64 KiB, such as one whose `members`
lists thousands of objects, arrives gzip-compressed with the frame's
`compressed` flag set, as a large snapshot does.

A client keeps the revision of what it holds, for each subscription, and
applies:

- no change before it holds the snapshot of its current subscription: that
  snapshot already includes it. A new subscribe, such as after an unsubscribe or
  a reconnect, holds no revision until its own snapshot arrives;
- no change at or below the revision it holds: its snapshot already includes it;
- the change one above the revision it holds on top of what it holds, then holds
  the change's revision.

A change more than one above the revision it holds means one was lost on the
way: Redis pub/sub delivers at most once, a failed publish drops the rest of its
batch's announcements, an instance drops a source's announcement while 1,000
are already waiting for it, and two processors briefly handling one source can
publish out of order. The last change lost stays unseen until the source's next
change or the next subscribe. The client then sends UNSUBSCRIBE
and SUBSCRIBE again for the topic, for a fresh snapshot, which re-sends the
source's objects too. A SUBSCRIBE to a topic the socket is already subscribed to
is ignored and sends no snapshot.

A socket's subscription to a topic serves everything on it: objects, the
snapshot and changes. A client that hands its frames to several consumers, such
as the map's objects and a group list, gets one snapshot for all of them. A
consumer that starts listening later gets no snapshot of its own, and a repair
re-sends the snapshot and the objects to every consumer. So one consumer owns
each topic: it reads every `event-type`, holds the topic's Object Group state
for the others, and is the one that sends UNSUBSCRIBE and SUBSCRIBE to repair
it.

A change a client cannot see, such as a Membership of a group Core does not hold,
arrives as a frame with no operations, so the revisions a client receives follow
each other.

The client applies a frame's operations in order:

- `group`: the group (id, key, name, `locked`, state), replacing the group the
  client holds under its key, or added if the client holds none. The Memberships
  it holds under the key stay as they are. Id, name and `locked` are the group's
  once the batch committed; the state is the one it had at that point of the
  batch. Renaming a group, retiring it and making it active again keep its id.
  A group deleted and then created again under its key is a new group, with a
  new id. When Core created it again before the processor handled the delete,
  no `group_removed` is sent: the client sees the new id in `group`, after an
  `emptied` if the old group had members.
- `members`: the key of a group and all its members, as in a snapshot's
  `memberships`, replacing the Memberships the client holds under that key. It
  comes right after the `group` of a group an integration just created, with the
  Memberships recorded under its key once the batch committed. `joined`
  operations for that key can come before or after it in the same frame, and
  may repeat its members.
- `group_removed`: the key of a group an integration deleted. The client drops
  the group and its Memberships. It may name a group the client does not hold,
  such as one created and deleted since its snapshot was read.
- `emptied`: the key of a group whose Memberships all ended at once, as when it
  is retired, when its member list arrives empty, or when Core deleted it while
  a new group already stands under its key.
- `joined`: an object, by id, became a member of the group with that key.
- `left`: an object stopped being a member of the group with that key.

`emptied`, `joined` and `left` may name a group the client does not hold, such as
one Core created after its snapshot was read. The client ignores those, so every
Membership it keeps belongs to a group in its list.

The cached replay on subscribe goes only to the socket that subscribed. That
includes its STARTING and FINISHED commands on `/user/queue/messages`. The same
user's other sockets, such as other browser tabs, receive nothing from it. A
replay stops early once its socket closes or stops receiving its pages, for
example when the subscription ends with `SUBSCRIPTION_FAILED`. A socket that is
still open then still gets FINISHED, so FINISHED does not mean the replay was
complete. The ERROR can arrive just before or just after it.

Subscriptions to `/topic/queue/event/{uuid}` normally require access to an
active source or layer.
[`LiveEventAccessPolicy`](src/main/java/com/opencop/websocket/business/usecase/event/LiveEventAccessPolicy.java)
performs that authorization before the registry adds the subscription. In
`opencop.dev.mode`, `OCMPWebSocketHandler` also accepts, without that check, the
same-character UUIDs used by local component tests.

That check happens only at subscribe. A subscription to an event topic is not
re-checked while it lasts, and archiving a source sends its subscribers nothing;
a new subscribe to it is denied.

Subscriptions to `/topic/watchbox/{uuid}` have no dev-mode bypass. They require
visibility of every layer in the active Watchbox at admission, and the delivery
path periodically re-authorizes the registered audience before broadcasting an
alert. A denied admission consumes the normal protocol-violation budget; a
server-initiated revocation does not.

## Heartbeats

The service uses two heartbeat mechanisms:

- `WebSocketConfig` sends a standard WebSocket Ping to every open session every
  20 seconds.
- `OCMPWebSocketHandler` starts a 20-second OCMP heartbeat deadline when a
  connection opens. Each client `HEARTBEAT` frame replaces it with a new
  25-second deadline.

If the OCMP deadline expires,
[`SessionExpiryKiller`](src/main/java/com/opencop/websocket/technical/spring/websocket/SessionExpiryKiller.java)
closes the connection with status `4403`. Pongs do not renew it. A failed server
ping also removes and closes the session.

Independently, a socket closes with `4401` when its login reaches its absolute
lifetime (`opencop.auth.session.absolute-lifetime`, 8 hours by default),
heartbeats or not. Reconnecting does not extend it.

## Connection closes

| Status | Reason |
| --- | --- |
| `1007` | Malformed binary Protobuf (`BAD_DATA`). |
| `1008` | `Protocol limit exceeded`: the socket's violation budget ran out. |
| `1009` | An inbound message above `websocket.max-inbound-message-size`. |
| `1011` | A send failed, the transport failed, or handling a SUBSCRIBE failed, such as its access check or cached replay read. |
| `4401` | `Session ended`: the login reached its absolute lifetime, or its session was already gone when the socket opened. The user must log in again before reconnecting. |
| `4403` | `Heartbeat expired`. |
| `4500` | The socket fell behind: over 1 MB of frames waiting, or a write stalled for more than 10 seconds. |

A reconnect is a new socket: it starts with no subscriptions, and every topic
subscribed again gets a fresh snapshot and cached replay.

## Runtime dependencies

The service uses:

- Redis for Spring Session, live-event cache reads, historical chunk delivery,
  and the live-event, notification, and history channels configured by
  [`CacheConfig`](src/main/java/com/opencop/websocket/technical/spring/config/CacheConfig.java);
- PostgreSQL for source and layer access checks wired by
  [`AppConfig`](src/main/java/com/opencop/websocket/technical/spring/config/AppConfig.java), and
  for the Object Group Snapshot read by
  [`JpaObjectGroupSnapshotReader`](src/main/java/com/opencop/websocket/technical/gateway/objectgroup/JpaObjectGroupSnapshotReader.java);
  and
- the OpenCOP SDK for the OCMP schema, shared models, Redis support, security
  principal, IAM services, and persistence adapters.

PostgreSQL and Redis connection properties are defined in
[`application.yml`](src/main/resources/application.yml). Its
[`SecurityConfig`](src/main/java/com/opencop/websocket/technical/spring/config/SecurityConfig.java)
permits `/actuator/health` and the `/ws` handshake and denies all remaining
HTTP requests.

**Deploy Core first.** Only Core runs the Flyway migrations, and every subscribe
to `/topic/queue/event/{uuid}` reads the `geo.object_group*` tables for its
Object Group Snapshot. Against a database Core has not migrated, that read
fails and the subscription ends with `SUBSCRIPTION_FAILED`.

## Clustered geo cleanup

In cluster mode, the regular Janitor discovers sources through a shared directory
without scanning the keyspace. A separate repair job periodically scans for
source-local markers and restores directory entries lost independently of the
source data, such as during a failover.

Missing directory membership delays stale index cleanup; live reads and payload
TTLs still work. Any later write in the source restores its membership, so repair
is a backstop for sources that remain quiet. It supplements the regular Janitor
and can run infrequently because it addresses deferred housekeeping.

Repair scans are paced, but their cost grows with the Redis keyspace. Choose a
schedule appropriate to the deployment. Configuration defaults and the disable
option are defined in
[`GeoDirectoryRepairProperties`](src/main/java/com/opencop/websocket/technical/gateway/cache/repair/GeoDirectoryRepairProperties.java).

Repair is leader-only work for the `websocket` role: a scheduled pass runs only
while its instance leads, and losing leadership cancels a pass in progress.

Standalone mode does not run directory repair. Switching `redis.mode` changes
the geo key namespace and does not migrate existing state.

## Build and test

The module compiles for Java 25, as configured by
[`opencop-parent/pom.xml`](../opencop-parent/pom.xml). Run its unit suite with
the repository Maven wrapper:

```bash
../mvnw test
```

The
[`component/support` guide](src/test/java/com/opencop/websocket/component/support/README.md)
documents the real-handshake, session-lifecycle, protocol, and external-seam
conventions used by the component suites.
