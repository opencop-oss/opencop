# OpenCOP Processor

The Processor is the Kafka worker for OpenCOP. It maps incoming records to
GeoJSON, validates them, updates the real-time Redis cache, persists accepted
features to PostgreSQL/PostGIS, handles notifications and background jobs, and
runs historical-track jobs.

The application starts from
[`OpenCopProcessorApp`](src/main/java/com/opencop/processor/OpenCopProcessorApp.java).
Listener topics, consumer groups, concurrency, retries, and batch sizes are
defined under `opencop.messaging-broker.listeners` in
[`application.yml`](src/main/resources/application.yml).

## Processing flows

| Input | Processor path | Result |
| --- | --- | --- |
| `opencop.event.external.raw` | [`RawIngestConsumer`](src/main/java/com/opencop/processor/technical/spring/consumer/RawIngestConsumer.java) calls [`MapRawToGeoHandler`](src/main/java/com/opencop/processor/business/usecase/event/MapRawToGeoHandler.java). | Decoded and mapped features are published to `opencop.geo.mapped`; record-local failures go to the raw dead-letter path. A mapped feature too large for one Kafka record (1 MiB less 16 KiB for its key and headers) is left out with a warning, and the rest of its record is published. Group Changes reported by the mapper are recorded in `geo.object_group_membership` before the batch is published (see [`GroupChangeRecorder`](src/main/java/com/opencop/processor/business/usecase/objectgroup/GroupChangeRecorder.java)); features carry no Object Groups. |
| `opencop.geo.mapped` | [`GeoValidationConsumer`](src/main/java/com/opencop/processor/technical/spring/consumer/GeoValidationConsumer.java) calls [`ValidateGeoFeature`](src/main/java/com/opencop/processor/business/usecase/event/ValidateGeoFeature.java). | Valid features are published to `opencop.geo.validated`. A feature whose `objectId` PostgreSQL cannot store (longer than 255 characters, or holding a NUL character) is dropped with a warning, since its save would fail the whole batch it is saved with. |
| `opencop.geo.validated` | [`RealTimeConsumer`](src/main/java/com/opencop/processor/technical/spring/consumer/RealTimeConsumer.java) calls [`RealTimeGeoFeatureHandler`](src/main/java/com/opencop/processor/business/usecase/event/RealTimeGeoFeatureHandler.java). | Current feature state is written to Redis and cache notifications are published. |
| `opencop.geo.validated` | [`PersistenceConsumer`](src/main/java/com/opencop/processor/technical/spring/consumer/PersistenceConsumer.java) maps and stores records independently of the real-time consumer. | Accepted features are stored in PostgreSQL/PostGIS; invalid records use the persistence dead-letter path. |
| `opencop.notification` | [`NotificationConsumer`](src/main/java/com/opencop/processor/technical/spring/consumer/NotificationConsumer.java) calls [`UserNotificationHandler`](src/main/java/com/opencop/processor/business/usecase/notification/UserNotificationHandler.java). | User notifications are delivered through the configured notification gateway. |
| `opencop.jobs` | [`GeoCacheHydrationConsumer`](src/main/java/com/opencop/processor/technical/spring/consumer/GeoCacheHydrationConsumer.java) dispatches through `JobHandlerRegistry`. | Supported background jobs, including cache hydration, are executed. |
| `opencop.history.jobs` | [`HistoricalTracksConsumer`](src/main/java/com/opencop/processor/technical/spring/consumer/HistoricalTracksConsumer.java) calls [`HistoricalJobIngressService`](src/main/java/com/opencop/processor/technical/gateway/history/HistoricalJobIngressService.java). | Historical jobs are admitted, queued, executed, and tracked in Redis. |

Memberships are a relation of their own, recorded only in `geo.object_group_membership`: objects
carry no Object Groups through the pipeline, the cache or history. A membership is recorded in the
source's order whether or not Core holds its group yet. A group ends when its source's mapper
reports it gone upstream, which is recorded in `geo.object_group_observation` while Core holds the
group (a key no integration created ends without a record), or when Core deletes it. Either way
the group's memberships end in order with the source's own messages, and its objects are left as
they are, each keeping its own stale time. A join to a group recorded gone is not recorded.

A source's mapper reports
[Group Changes](../sdk/src/main/java/com/opencop/core/sdk/ports/gateway/mapping/ingress/GroupChange.java)
with its messages: an object joins or leaves a group; a member list makes the listed objects the
group's whole membership, every other member leaving it; or a group is gone upstream. A member list,
like a join, is not recorded while its group is recorded gone.

Core removes a source's rows wholesale in two cases only, under the source's row lock that the
processor's recording also takes: archiving deletes its memberships, and moving its connection to
another integration deletes its memberships and observations, so the new integration's groups
inherit none of what the old one recorded. The processor records an integration's Group Changes
only while the source is live and bound to that integration, so raw records still in flight for the
old integration, or decoded with its cached mapper in the minute after the move, are dropped. That
holds for the Group Changes Core publishes for an extension operation too, which name its
integration; only Core's records of what it did to a group need just a live source.

Otherwise the processor is the only writer of `geo.object_group_observation`. The host tells it
what it did to a group, and the Group Changes a capability of a connection or an extension operation
managing it reported, with a record on the raw topic under the source's key, recognised before any
mapper runs by its `opencop-type` header:

| `opencop-type` | Payload | Effect, in the source's order |
|---|---|---|
| `object-group-deleted` | [`ObjectGroupDeleted`](../sdk/src/main/java/com/opencop/core/sdk/model/objectgroup/ObjectGroupDeleted.java) | Ends the group's memberships and forgets it was gone upstream, so nothing of the deleted group is left. |
| `object-group-reactivated` | [`ObjectGroupReactivated`](../sdk/src/main/java/com/opencop/core/sdk/model/objectgroup/ObjectGroupReactivated.java) | Sent with every create of the group. Forgets the group was gone upstream, so joins reported from then on are recorded; memberships its retirement ended stay ended, and a retirement still in flight before it cannot leave the group retired. |
| `group-changes-reported` | [`GroupChangesReported`](../sdk/src/main/java/com/opencop/core/sdk/model/objectgroup/GroupChangesReported.java) | Published by Connect for a connection's on-connect action or task, or by Core for an extension operation managing the connection, naming the integration that reported them. Records its Group Changes as the source's, exactly as a mapper's; a change the host cannot record dead-letters the record. Nothing the connection receives can make one. A record that names no integration, published by a Connect from before records named one, is recorded while the source is live, whatever integration it is bound to. |
| `import-instruction` | [`ImportInstruction`](../sdk/src/main/java/com/opencop/core/sdk/model/dataimport/ImportInstruction.java) | Published by Core for a connection's extension, or by Connect for its task or on-connect action, naming one of the source's imports and a `kind`. `hide` republishes on the mapped topic the latest stored revision of each object the import produced up to it, stale at that moment, then, once the batch is published, forgets those objects; an object with no stored revision yet is hidden from the last revision the batch mapped of it, and one the batch did not map is skipped with a warning. `forget` drops the record of what the import produced. `join` and `leave` name a `groupKey` and the asking integration: every object the import holds at that point of the batch, those its records earlier in the batch produced included, joins or leaves the group, as that integration's Group Changes, admitted as they are; an object id the host cannot record as a member is left out, and an import with no record changes nothing. A kind the processor does not know, or a group key it cannot record, dead-letters the record. |
| `attachments-reported` | [`AttachmentsReported`](../sdk/src/main/java/com/opencop/core/sdk/model/media/AttachmentsReported.java) | Published by Connect for a connection's task, naming the task's integration: files the source keeps, each named by its SHA-256, attached to one of its objects. Each is linked in the batch's transaction, while the source is live and bound to that integration, to the file the source keeps under that content, once per object and within `opencop.media.max-attachments-per-event`; a file the source does not keep is not linked. A record naming a file without a valid SHA-256 dead-letters. |

These values are stable wire names; Core and Connect set them, and no other raw record carries an
`opencop-type` the processor recognises.

A raw record whose `opencop-content-kind` is `import-envelope` names a file in blob storage, and the
mapper in `opencop-mapper-id` that reads it, instead of carrying a payload. Core sends one for a
layer import, naming the layer in `opencop-layer-id`. One with no `opencop-layer-id` is a
connection's file imported onto its own source: its objects land on the source with `DATA_SOURCE`
provenance, as the source's own. What a file's mapper reports beside its features, Object Group
changes, tasks or attachments, is dropped: a layer holds no Object Groups, and the mappers that read
imported files report nothing. An envelope whose file is gone, or whose file or icons the blob
store fails to read or keep past its client's own retries, fails its own record, and the rest of its
batch, live records included, goes on. One the store failed is dead-lettered with failure kind
`INFRA`: replay it once the store is back. Whatever published the import already counts it
published, and a replay after a `hide` of that import brings its objects back, so replay it first.

Before mapping an archive such as a KMZ, layer or source alike, the processor reads the images it
bundles as icons of the layer or source, and its mapper reads the archive without them. After
mapping, only the icons its features name are kept, before the batch publishes them: a file its
mapper refuses, or fails to map, keeps none. A KMZ past 10,000 entries or 50 MiB unzipped, every entry
counted, is refused, layer or source alike: nothing of it is mapped and the import logs a WARN with
`KMZ_TOO_LARGE` under its import id. A layer import has already been answered 202 by then, as for
any file the processor fails to map, so its layer stays empty with no error to its user. The features point at one URL per icon, naming no
owner, which Core serves to whoever can read a layer or source linked to it. An icon is kept once
per image, whoever imported it: another layer or source importing the same image only links it, and
its URL stays as it is. A feature shows only an icon its file bundles, one Core already serves,
or an image inline in the href: one naming anything else, as an image on another host or a script,
gets the default point marker, with a mapping warning, so no viewer's browser fetches from, or runs,
what a file names. A point naming no icon at all gets the default marker too. An href names an
image relative to each of the archive's KML documents in turn, then from its root, first as written,
then percent-decoded, as a URL is, and a path differing only in case when none matches exactly.
Three cases are known to fall short: an archive holding several KML documents resolves each href
against the first document it matches from, so two documents naming the same relative path both
show the first one's image; a gzipped KMZ is mapped but its images are not read, so its features
get the default marker; and an image is kept and served under its extension's type whether or not
it reads as an image, always with `nosniff`, so a browser never takes it for anything else.

A connection's raw record carrying `opencop-import-id`, and no `opencop-layer-id`, is mapped by the
source's own mapper as any record it receives, its Group Changes, tasks and attachments included,
and kept out of real-time telemetry. The processor applies a batch's import records and
instructions in the source's order, so an instruction finds what its import produced up to it, even
earlier in the same batch, and finds nothing after a hide or forget of the import. It records which
of the source's objects each import produced in `geo.import_object` together with the batch's
memberships, in one transaction holding the source, before the batch is published: a batch that
fails to record leaves the import record as it was, and a source no longer live records nothing. A
record that fails to map records nothing. Archiving the source, or moving its connection to another
integration, deletes its import records; the objects stay as they are.

[`ByodSourceConsumer`](src/main/java/com/opencop/processor/technical/spring/config/byod/ByodSourceConsumer.java)
reads source definitions from `opencop.byod.sources`, and
[`ByodConsumerManager`](src/main/java/com/opencop/processor/technical/spring/config/byod/ByodConsumerManager.java)
creates and removes the corresponding source consumers. The
`opencop.byod.runtime` and `opencop.byod.consumer` settings in `application.yml`
control status updates, polling, retry, and container limits.

## Runtime dependencies and configuration

Processor configuration uses Spring properties and the optional
`/run/secrets/` config tree declared in `application.yml`.

- Kafka is required for every processing flow. Set
  `opencop.messaging-broker.provider` with `MESSAGING_BROKER_PROVIDER` to
  `local` or `azure-event-hub`. Provider settings use the
  `opencop.messaging-broker.properties` prefix defined by
  [`LocalProviderProperties`](../sdk/src/main/java/com/opencop/core/sdk/technical/gateway/broker/kafka/properties/LocalProviderProperties.java)
  and
  [`AzureProviderProperties`](../sdk/src/main/java/com/opencop/core/sdk/technical/gateway/broker/kafka/properties/AzureProviderProperties.java).
- PostgreSQL/PostGIS persistence uses `opencop.db.url`, `opencop.db.username`,
  `opencop.db.password`, and `opencop.db.driver`, bound through
  `spring.datasource` in `application.yml`. It stores accepted features,
  notifications, and BYOD runtime observations.
- Redis uses `redis.host`, `redis.port`, `redis.password`, and `redis.ssl`.
  It stores the real-time cache and historical job state and carries cache,
  notification, and history pub/sub events.
- Blob access uses `cloud.blob.container-name`, `cloud.blob.account-name`,
  `cloud.blob.account-key`, and `cloud.blob.endpoint`. Raw import mapping and
  oversized dead-letter payload storage use the blob client in
  [`MapRawToGeoHandler`](src/main/java/com/opencop/processor/business/usecase/event/MapRawToGeoHandler.java)
  and
  [`DeadLetterPayloadStore`](src/main/java/com/opencop/processor/technical/spring/dlt/DeadLetterPayloadStore.java).
- Historical worker limits and TTLs use the `opencop.history.execution`
  prefix in `application.yml`.
- Watchbox retention cleanup is leader-only work for the `processor` role,
  set in `application.yml`. Leadership is `static` unless
  `OPENCOP_LEADERSHIP_MODE` selects `kubernetes`.

The service listens on port `8080` by default. Spring Boot Actuator exposes
`GET /actuator/health`; `management.endpoints.web.exposure.include` in
`application.yml` limits web exposure to that endpoint.

## Upgrading to Object Groups

A processor from before Object Groups cannot read Core's `object-group-deleted`,
`object-group-reactivated` and `object-group-renamed` records on the raw topic, nor the
`group-changes-reported` records Connect publishes for on-connect actions: it dead-letters them, so
a deleted group's memberships stay, a reactivated group stays retired, a rename is not announced to
browsers, and an action's reported Group Changes are lost.

- **Deploy Core first.** Only Core runs the Flyway migrations, and the processor reads and
  writes the `geo.object_group*` tables on every raw batch that carries Group Changes or Core's
  group records, so it must never run against a database Core has not migrated. Starting the
  processor only once Core is healthy, as it already must for its startup bootstrap, guarantees
  this.
- **Finish the processor rollout before deploying an integration version that creates or deletes
  Object Groups or reports Group Changes.** Nothing else turns those operations on: once such an
  integration runs, any of its connections can change its groups. An old processor still running,
  or an old instance in the same consumer group during a rolling deploy, dead-letters Core's
  records and ignores Group Changes. Until such an integration is deployed nothing is produced, so
  upgrading Core and Connect before the processor is safe.
- **Healing group changes an old processor dead-lettered.** They sit in the raw dead-letter topic
  at stage `RAW`, failed with a `MissingHeaderException` for `opencop-object-id`, with a payload of
  `{"groupKey": ..., "change": ...}` and the source in the record's context. The processor does
  not replay them. If Core still lists the group, have its integration create it again; if not,
  have it delete the group again. Either queues a new record in the source's order. A record the
  processor dead-letters itself keeps its `opencop-type`. A dead-lettered `object-group-renamed`,
  whose payload is only `{"groupKey": ...}`, needs no healing: the name is in Core's row, and the
  next Object Group Snapshot carries it. Group Changes an on-connect action reported need no
  healing: its next run reports them again.
- **Per-connection order starts once the raw topic has drained.** Connect now keys raw records by
  source id. Records already on the topic, and those from Connect instances not yet upgraded, are
  unkeyed and can be mapped out of order with newer ones. Those older records may carry an
  `opencop-type` naming a Java class; the processor reads them as the source's own messages.
- **A Postgres outage now holds raw ingest instead of dead-lettering it.** The raw stage records
  memberships, so a batch that fails on the database is retried in place every five seconds until
  Postgres returns, rather than sent to the raw DLT after two retries. Live objects stop reaching
  the map for that time. It shows as growing consumer lag on `opencop-raw` and as repeated
  `Raw ingest batch failed` errors; ingest resumes from where it stopped once Postgres is back.

## Build, test, and run

The project compiles for Java 25 as configured by
[`opencop-parent/pom.xml`](../opencop-parent/pom.xml). There is no root Maven
aggregator, so install the SDK before building this module:

```bash
(cd sdk && ../mvnw install)
(cd processor && ../mvnw test)
(cd processor && ../mvnw package)
```

With Kafka, PostgreSQL/PostGIS, Redis, blob, and provider properties supplied,
run the worker with:

```bash
cd processor
../mvnw spring-boot:run
```
