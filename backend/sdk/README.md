# OpenCOP SDK

The SDK is the shared Java library used by the OpenCOP services. It contains
cross-module models and contracts as well as reusable implementations for
mapping, messaging, persistence, security, and external storage.

Bundled and separately built plugins use the SDK's capability interfaces.
Plugin authors can build against the SDK for the OpenCOP release they target.
Whether an existing customer JAR will continue to work across host upgrades
remains an open compatibility question.

## Contents

- [Main packages](#main-packages)
- [Payloads and mapping](#payloads-and-mapping)
- [SIDC compatibility](#sidc-compatibility)
- [Integration support](#integration-support)
- [Security](#security)
- [Legacy Processor plugin API compatibility](#legacy-processor-plugin-api-compatibility)
- [Connection capabilities](#connection-capabilities)
- [Connection mapping declarations](#connection-mapping-declarations)
- [Build and test](#build-and-test)

## Main packages

- [`model`](src/main/java/com/opencop/core/sdk/model) contains the shared
  connection, data-source, history, job, mapping, media, notification, push,
  runtime-feature, visibility, and watchbox data structures.
- [`business`](src/main/java/com/opencop/core/sdk/business) contains reusable
  provider-neutral policies, factories, and models.
- [`ports`](src/main/java/com/opencop/core/sdk/ports) contains contracts used at
  application and integration boundaries, including brokers, caches, decoders,
  persistence, mappers, secrets, sockets, and media stores.
- [`technical`](src/main/java/com/opencop/core/sdk/technical) contains reusable
  adapters and framework integration. Services choose which of these
  components to import.

## Payloads and mapping

The mapping engine can extract records from CSV, JSON, XML, and KML and apply
the configured transformation operations before building mapped features. Its
main entry point is
[`MapperFacade`](src/main/java/com/opencop/core/sdk/technical/mapper/MapperFacade.java);
the extractor and transformer implementations are under
[`technical/mapper/engine`](src/main/java/com/opencop/core/sdk/technical/mapper/engine).
The checked-in KML/KMZ mapper profile is
[`kml+kmz.v1.json`](src/main/resources/profiles/mappers/kml+kmz.v1.json).
A placemark whose geometry the KML extractor cannot read, as one with a
coordinate that is not a number or a ring of fewer than three points, fails
alone with `KML_GEOMETRY_ERROR`, naming the placemark and why, and the
document's other placemarks are mapped. A ring whose last point does not repeat
its first is closed, as Google Earth draws it.

## Integration support

The SDK provides ports and selected implementations for common service
integrations:

- Kafka broker publication and provider configuration under
  [`technical/gateway/broker`](src/main/java/com/opencop/core/sdk/technical/gateway/broker);
- Redis-backed cache and historical-job operations under
  [`technical/gateway/cache`](src/main/java/com/opencop/core/sdk/technical/gateway/cache)
  and
  [`technical/gateway/history`](src/main/java/com/opencop/core/sdk/technical/gateway/history);
- PostgreSQL repositories under
  [`technical/gateway/db`](src/main/java/com/opencop/core/sdk/technical/gateway/db);
- Azure Blob Storage adapters under
  [`technical/gateway/blob`](src/main/java/com/opencop/core/sdk/technical/gateway/blob)
  and
  [`technical/gateway/media`](src/main/java/com/opencop/core/sdk/technical/gateway/media);
- Leadership coordination, static or through a Kubernetes Lease with the
  fabric8 client, under
  [`technical/leadership`](src/main/java/com/opencop/core/sdk/technical/leadership);
  and
- Vault KV v2 secret storage under
  [`technical/gateway/secrets`](src/main/java/com/opencop/core/sdk/technical/gateway/secrets).

Database schema changes shared by the services are versioned as
[`Flyway migrations`](src/main/resources/db/migration).

## Security

[`technical/security`](src/main/java/com/opencop/core/sdk/technical/security)
contains the shared OpenCOP principal, JWT authority conversion, audience
validation, Spring Security wiring, and Redis session configuration. The
services supply their own admission and authorization behavior around these
building blocks.

## Legacy Processor plugin API compatibility

The types under
[`ports/plugin`](src/main/java/com/opencop/core/sdk/ports/plugin) remain part of
the SDK as a compatibility surface for consumers of the legacy annotated
Processor plugin API. That API is separate from startup integration capability
providers, which contribute ordinary Spring beans through the contracts under
[`business/model/integration/capability`](src/main/java/com/opencop/core/sdk/business/model/integration/capability).
The legacy annotated API has no external Processor plugin discovery or
deployment runtime in this repository.

## Connection capabilities

An integration adds to its connections through **capabilities**: Spring beans it
contributes for each connection schema it declares. Each capability runs in one
of the services, and the host lends it **facilities**, what it may read or
change about the connection, through a **context**. The host confines every
facility to the one connection, and to the integration the connection is bound
to.

| Capability | Runs in | When |
| --- | --- | --- |
| [Extension operation](src/main/java/com/opencop/core/sdk/ports/integration/connection/extension/ExtensionOperation.java), declared by a [`ConnectionExtensionCapability`](src/main/java/com/opencop/core/sdk/ports/integration/connection/extension/ConnectionExtensionCapability.java) | Core | For one HTTP request under `/v1/connections/{sourceId}/extensions/{extensionId}` |
| Delete hook, `ConnectionExtensionCapability.afterConnectionDeleted` | Core | Once the connection's archive has committed |
| [On-connect action](src/main/java/com/opencop/core/sdk/ports/integration/connection/behavior/capability/OnConnectAction.java) | Connect | Each time the connection connects, and again when its settings, or the records any of its actions declares it reads, change while it stays connected |
| [Task handler](src/main/java/com/opencop/core/sdk/ports/integration/connection/behavior/capability/ConnectionTaskHandler.java) | Connect | For each connection task of its kind, while the connection is connected |
| Ingress mapper, through its [mapping reports](src/main/java/com/opencop/core/sdk/ports/gateway/mapping/ingress/MappingReports.java) | Processor | For each record it maps |

### Contexts

Every context extends [`ConnectionView`](src/main/java/com/opencop/core/sdk/ports/integration/connection/ConnectionView.java): the
connection's source id, the integration schema it binds to, its effective
settings, its setup, and a reader for the secrets its setup references. Each
then lends the facilities its runtime is granted:

- [`ConnectionExtensionContext`](src/main/java/com/opencop/core/sdk/ports/integration/connection/extension/ConnectionExtensionContext.java),
  for an operation declared with `ExtensionOperation.read(..)` and for a delete
  hook, lends readers. It lives for one request, or one run of the hook.
- [`ManagingExtensionContext`](src/main/java/com/opencop/core/sdk/ports/integration/connection/extension/ManagingExtensionContext.java), for
  an operation declared with `ExtensionOperation.manage(..)`, lends writers, task
  dispatch, instructions about the connection's imports and Group Change
  reports. Only those who administer the connection may invoke such an
  operation.
- [`OnConnectActionContext`](src/main/java/com/opencop/core/sdk/ports/integration/connection/behavior/action/OnConnectActionContext.java)
  lives for one run of the action.
- [`ConnectionTaskContext`](src/main/java/com/opencop/core/sdk/ports/integration/connection/behavior/task/ConnectionTaskContext.java) lives
  for one attempt at the task.

Once an action's run or a task's attempt ends, whether it returned, threw,
outlived its time limit or was stopped, every facility its context lent throws
`IllegalStateException`: a capability that ignores its interruption cannot go on
acting for the connection.

### Grant matrix

| Facility | Read operation | Manage operation | Delete hook | On-connect action | Task |
| --- | --- | --- | --- | --- | --- |
| Connection view | ✓ | ✓ | ✓ | ✓ | ✓ |
| Records, by extension id | reader, any extension of the integration | writer, own extension; reader, any extension of the integration | reader, any extension of the integration | reader, any extension of the integration | writer, any extension of the integration |
| Files of the integration | reader | writer | reader | reader | writer |
| Object Groups | reader | writer; Group Change reports, by object | reader | Group Change reports, by object or by import | Group Change reports, by object or by import |
| Extension secret entry | reader | writer | reader | reader, any extension of the integration | — |
| Task dispatch | — | ✓ | — | ✓ | — |
| Publish to the connection's own ingress mapper | — | — | — | ✓ | ✓ |
| Publish an import into the connection's source | — | — | — | — | ✓ |
| Keep files as the source's media, and attach them to its objects | — | — | — | — | ✓ |
| Hide or forget an import | — | ✓ | — | — | — |
| Write on the connection's socket | — | — | — | — | ✓ |

An extension operation reads its own records through `records()`, which a
managing operation also writes, and any other extension of its integration's
through `records(extensionId)`, to read only. An on-connect
action reads the records of the extensions it declares in `recordsRead()` as
they were when its run started, and any other extension's records as they are
when it reads them. A write to the records of an extension any of the
connection's actions declares runs the connection's actions again; a write to
any other extension's records runs none.

### Readers and writers

Each facility is a reader interface and a writer interface that extends it:

- [`ConnectionRecords`](src/main/java/com/opencop/core/sdk/ports/integration/connection/extension/ConnectionRecords.java) and
  [`WritableConnectionRecords`](src/main/java/com/opencop/core/sdk/ports/integration/connection/extension/WritableConnectionRecords.java);
- [`ConnectionFiles`](src/main/java/com/opencop/core/sdk/ports/integration/connection/file/ConnectionFiles.java) and
  [`WritableConnectionFiles`](src/main/java/com/opencop/core/sdk/ports/integration/connection/file/WritableConnectionFiles.java);
- [`ConnectionObjectGroups`](src/main/java/com/opencop/core/sdk/ports/integration/connection/extension/ConnectionObjectGroups.java) and
  [`WritableConnectionObjectGroups`](src/main/java/com/opencop/core/sdk/ports/integration/connection/extension/WritableConnectionObjectGroups.java);
- [`ExtensionSecretEntry`](src/main/java/com/opencop/core/sdk/ports/integration/connection/extension/ExtensionSecretEntry.java) and
  [`WritableExtensionSecretEntry`](src/main/java/com/opencop/core/sdk/ports/integration/connection/extension/WritableExtensionSecretEntry.java).

The access an operation needs is the factory it is declared with: `read(..)`
takes a handler of the reading context, and `manage(..)` one of the managing
context. The types guard against mistakes, not against a hostile plugin:
plugins run in the host's process.

A record write names the revision it expects: the one the record was read at,
none for a new record, or any. It is refused with
`CONNECTION_RECORD_REVISION_CONFLICT` when the record is not at that revision,
and with `CONNECTION_RECORD_LIMIT` when it would pass the host's caps. Every record
write, from Core or from Connect, lets Connect know; see
[How Connect learns of changes](../connect/README.md#how-connect-learns-of-changes).

### Connection tasks

A connection task is durable work the Connect instance running a connection
carries out with a [task handler](src/main/java/com/opencop/core/sdk/ports/integration/connection/behavior/capability/ConnectionTaskHandler.java).
An integration declares each kind as a
[`TaskKind`](src/main/java/com/opencop/core/sdk/ports/integration/connection/behavior/task/TaskKind.java): a stable name, in lowercase
kebab-case and unique within the integration, the record its payload is, and a
dedupe key naming the work a payload asks for.

- **Asking for work.** A managing operation or an on-connect action calls
  `tasks().dispatch(kind, payload)`; an ingress mapper reports a
  [`ConnectionTaskRequest`](src/main/java/com/opencop/core/sdk/ports/integration/connection/behavior/task/ConnectionTaskRequest.java) in its
  mapping reports. A dispatched task is stored before `dispatch` returns, and a
  mapper's once its record is mapped, so both survive restarts. Asking again for the same work, the same kind and dedupe key, while
  it is pending or running adds nothing. An encoded payload is at most 16 KiB,
  and a dedupe key at most 200 characters.
- **Payloads.** The host encodes and decodes the payload record itself. A
  payload record only ever gains fields: a stored payload is read ignoring the
  fields its record no longer declares, and a field it lacks is read as null, so
  a payload record declares no primitive fields. A payload that cannot be read
  as its kind's record is logged and deleted.
- **Running.** Connect claims a connection's tasks only while it is connected,
  and only those its integration dispatched of a kind an enabled handler runs: a
  task of another kind waits, using no attempt, until such a handler is
  enabled. It runs a few at a time per connection, away from the connection's
  read loop and its on-connect actions. An attempt that throws or outlives its
  time limit is tried again later, with a growing delay, until the handler's
  attempts run out; `giveUp` then runs, told how the last attempt failed, and
  the task is deleted. A task claimed again after the instance running its last
  attempt went down is given up without another attempt, so one that takes its
  instance down still runs out of attempts. Make each attempt, and the give-up,
  safe to repeat: an earlier one may have got part of the way, and one whose
  instance is lost before the task is deleted runs again.
- **Writing on the socket.** A task's `channel().send(..)` writes the
  integration's protocol messages through the session running the connection
  when the write starts. The connection's access mode governs only the map
  features Core pushes, so a task writes on a connection that may only read. A
  write still running after `opencop.connect.tasks.send-timeout` (30 seconds by
  default) restarts the connection; a task's own time limit never closes the
  socket.

### Mapping reports

Beside the objects it maps, an ingress mapper's result carries
[`MappingReports`](src/main/java/com/opencop/core/sdk/ports/gateway/mapping/ingress/MappingReports.java):
the Group Changes it saw, in the order they happened, the connection tasks it
asks for, and the URLs to attach to its objects, such as the video stream a
message points at. The host records the Group Changes and stores the tasks once
the record is mapped. Once the record's batch is published, it attaches each
URL to the object of the source the record came from: once per object and URL,
within the per-event attachment limit, and only a URL it can play or open.

### Imports

An import is content a capability brings into its connection's source in one
intake, such as the contents of a file. A task publishes it with
`imports().publish(importId, payloads, files)`, under an import id it mints and
keeps: first the payloads, which the Processor maps as any message the
connection receives, mapping reports included; then the files its integration
keeps on the connection, each a `FileImport` naming the mapper that reads it.
The call returns once Kafka acknowledged all of it, and throws when it did not,
so a task records its import done only once it is published, and tries again
under the same import id otherwise. The Processor records which of the
source's objects each import produced, in the order the connection's messages
arrive.

The Processor reads a file from the file store, maps it onto the connection's
source as a layer import maps a file onto its layer, and records what it
produced under the import, in the same order. A file deleted before the
Processor reached it is never read: its import fails alone. A KMZ is read within
the entry and size limits of
[`KmzUtil`](src/main/java/com/opencop/core/sdk/helper/zip/KmzUtil.java), whatever
imports it; one past either limit maps nothing. The icons a KMZ bundles, those
its features name, are kept as the source's, and served to whoever can read the
source.

A managing operation then acts on an import by its id, never by its objects,
through its context's `importInstructions()`, a
[`ConnectionImportInstructions`](src/main/java/com/opencop/core/sdk/ports/integration/connection/dataimport/ConnectionImportInstructions.java):

- `hide(importId)` takes every object the import produced off the live map,
  objects live messages updated since included, by republishing each one's
  latest stored revision stale at that moment, then forgets those objects;
- `forget(importId)` forgets which objects the import produced, leaving them as
  they are.

An instruction is applied after everything the connection published before it,
and returns once the broker acknowledged it, so a caller that sees it fail may
try again. An import the host has no record of, or forgot, hides nothing. A
hide starts from what is stored: an object the import produced moments before,
not stored yet, has no revision to hide and stays, with a warning.

A task or an on-connect action changes the Object Group memberships of what an
import produced, again by its id, through
[`ImportGroupChanges`](src/main/java/com/opencop/core/sdk/ports/integration/connection/dataimport/ImportGroupChanges.java):
`join(importId, groupKey)` and `leave(importId, groupKey)`. The host applies
each to the objects it recorded for the import when it reaches the change, in
order with what the connection published before it, so an import's payloads
published first are all included. Nothing is kept for later: an object the
import produces afterwards joins nothing until a later change, and an import the
host has no record of changes nothing. Such changes are admitted as the
integration's own Group Changes are.

### Media

A task keeps files as media of the connection's source through `media()`.
`keep(filename, content)` stores a file under the upload rules a user's
attachment follows, by its name's extension and its format's cap, and answers it
kept, named by its SHA-256, or refused, with the rules' reason. A file is kept
once per source and content, so keeping it again stores nothing new.
`attach(attachments)` attaches kept files, each named by its SHA-256, to the
source's objects by object id, in order with what the connection published
before: an object gets each file once and none past
`opencop.media.max-attachments-per-event`, and a file the source no longer keeps
is not attached. One call carries as many attachments as one raw record holds;
a task splits more across calls.

### The write guard

Every write to a connection's facilities is made only while the connection is
live and still bound to the writer's integration: records, files, tasks, Object
Groups, secret entries and media. A write made after the connection was deleted, or
moved to another integration, keeps nothing:

- on Connect, a task's or an on-connect action's write throws
  [`ConnectionRefusedException`](src/main/java/com/opencop/core/sdk/ports/integration/connection/ConnectionRefusedException.java),
  whose reason is `DELETED` or `REBOUND`;
- in Core, an extension operation whose write is refused is answered as any
  change to a deleted connection, or to a connection moved to another
  integration than the one invoked;
- the Group Changes a mapper, an on-connect action, a task or an extension
  operation managing the connection reports, by object or by import, the tasks
  a mapper asks for, the URLs a mapper reports to attach, and the files a task
  attaches, are recorded only while the same holds; otherwise they are dropped,
  with a log. A URL is also not fetched to probe its stream while its mapper's
  integration is not the connection's, as last checked: that check is cached
  for up to an hour, so a URL reported soon after the connection was archived or
  moved may still be probed, though it is attached only if the check, made again
  while the connection is held, still passes.

### Lifecycle

Each facility decides what deleting a connection, or moving it to another
integration, does to it. A step inside the deletion's or the move's transaction
fails it; a step after the commit cannot undo it, so its failure is logged.

| Facility | Connection deleted | Connection moved to another integration |
| --- | --- | --- |
| Records | Kept, for history | The move is refused while any remain (`CONNECTION_RECORDS_PRESENT`) |
| Object Groups | Kept, as records are | The move is refused while any remain (`CONNECTION_OBJECT_GROUPS_PRESENT`) |
| Object Group memberships | Ended: no object belongs to the groups any more | Cleared, so the new integration's groups inherit nothing |
| Extension secret entries | Retired once the delete hooks ran | Retired once the move commits, unless the connection is bound to the integration again by then |
| Connection tasks | Deleted | Deleted; an attempt still running for the left integration is stopped once the connection connects for the new one, so it no longer publishes or sends on it |
| Files | Deleted once the deletion commits | The left integration's files are deleted once the move commits, unless the connection is bound to that integration again by then |
| Import records | Deleted; the objects stay as they are | Deleted, so the new integration acts on none of the left one's imports |
| Media | Kept with the archived source, attached as it was | Kept by the source, attached as it was |

## Connection mapping declarations

Integration providers contribute `ConnectionMappingContribution` beans through
the `CONNECTION_MAPPING` capability. Core indexes each declaration by the exact
integration ID, schema version, and protocol. A declaration lists permitted
mapper ID and framing ID pairs; mapper versions are resolved separately from
the integration schema. For example, version 1 of the native schema permits only
the KLV ingress mapper for RTSP. A provider that declares a connection protocol
must register one mapping rule for that protocol.
An identity-only integration with no connection protocol needs no mapping rule.

## Build and test

The module compiles for Java 25, as configured by
[`opencop-parent/pom.xml`](../opencop-parent/pom.xml). Run its test suite with
the repository Maven wrapper:

```bash
../mvnw test
```
