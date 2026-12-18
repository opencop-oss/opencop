// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.component.general.connection;

import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchema;
import com.opencop.core.sdk.business.model.integration.connection.extension.BinaryContent;
import com.opencop.core.sdk.business.model.integration.connection.extension.ConnectionRecord;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExpectedRevision;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionBody;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionDescriptor;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionMethod;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionResponse;
import com.opencop.core.sdk.business.model.integration.connection.settings.NoConnectionSettings;
import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionCapability;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionContext;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionException;
import com.opencop.core.sdk.ports.integration.connection.extension.ExtensionFailure;
import com.opencop.core.sdk.ports.integration.connection.extension.ExtensionOperation;
import com.opencop.core.sdk.ports.integration.connection.extension.ExtensionRequest;
import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.SequenceInputStream;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.IntSupplier;
import java.util.stream.Stream;

/**
 * A test-only extension on the generic test integration, standing in for an integration's own: it
 * echoes what the host handed it, keeps records through the host's store, runs the test's script,
 * and reports its delete hook to a probe, so a test sees the request reach the extension intact,
 * its records stay confined, and its connection's deletion released with its Object Groups still
 * readable.
 */
record FixtureConnectionExtension(
    IntegrationConnectionSchema schema,
    String id,
    DeleteHookProbe probe,
    ExtensionScript script,
    boolean failsOnDelete)
    implements ConnectionExtensionCapability<NoConnectionSettings> {

  static final String ID = "fixture-sync";
  static final String OTHER_ID = "fixture-other";
  static final String MISSING_ITEM = "missing";
  static final String MISSING_ITEM_CODE = "FIXTURE_ITEM_NOT_FOUND";
  static final String MISSING_RECORD_CODE = "FIXTURE_RECORD_NOT_FOUND";
  static final String COLLECTION = "entries";
  static final String REVISION_PARAMETER = "revision";
  static final String FILE_TYPE = "application/zip";
  static final String BROKEN_FILE = "broken";
  static final String BROKEN_FILE_FAILURE = "The file failed part-way";

  /**
   * A name a caller must never be offered as is: a path, quotes, a header break and a right-to-left
   * override.
   */
  static final String FILE_NAME = "../reports/q3 \"final\"\r\n\u202e.zip";

  /** A file whose first read reports how many of the pool's connections are in use. */
  static final String PROBED_FILE = "probed";

  private static final int FILE_BYTES = 200_000;
  private static final AtomicInteger CLOSED_FILES = new AtomicInteger();
  private static final AtomicReference<IntSupplier> CONNECTIONS_PROBE =
      new AtomicReference<>(() -> -1);
  private static final AtomicInteger CONNECTIONS_WHILE_STREAMING = new AtomicInteger(-1);

  @Override
  public Class<NoConnectionSettings> settingsType() {
    return NoConnectionSettings.class;
  }

  @Override
  public ExtensionDescriptor descriptor() {
    return new ExtensionDescriptor("Fixture sync", "Test-only extension");
  }

  @Override
  public List<ExtensionOperation<NoConnectionSettings, ?, ?>> operations() {
    return Stream.of(
            itemOperations(),
            recordOperations(),
            secretOperations(),
            scriptOperations(),
            fileOperations())
        .flatMap(List::stream)
        .toList();
  }

  /** Stream a file to the caller; {@link #BROKEN_FILE} fails half-way through. */
  private List<ExtensionOperation<NoConnectionSettings, ?, ?>> fileOperations() {
    return List.of(
        ExtensionOperation.<NoConnectionSettings, Void, BinaryContent>read(
            ExtensionMethod.GET,
            "/files/{name}",
            ExtensionBody.none(),
            ExtensionResponse.binary(FILE_TYPE),
            (context, request) -> file(request.pathVariable("name"))));
  }

  private static BinaryContent file(String name) {
    var bytes = fileBytes();
    InputStream content =
        BROKEN_FILE.equals(name)
            ? new SequenceInputStream(
                new ByteArrayInputStream(bytes, 0, bytes.length / 2), new FailingInputStream())
            : new ByteArrayInputStream(bytes);
    if (PROBED_FILE.equals(name)) {
      content = new SequenceInputStream(new ProbingInputStream(), content);
    }
    return new BinaryContent(
        FILE_NAME,
        new FilterInputStream(content) {
          @Override
          public void close() throws IOException {
            CLOSED_FILES.incrementAndGet();
            super.close();
          }
        });
  }

  /** A file large enough to span many of the host's copy buffers. */
  static byte[] fileBytes() {
    var bytes = new byte[FILE_BYTES];
    for (var index = 0; index < bytes.length; index++) {
      bytes[index] = (byte) (index % 251);
    }
    return bytes;
  }

  /** Reports, on the next {@link #PROBED_FILE} read, what the probe returns then. */
  static void probeConnectionsWith(IntSupplier probe) {
    CONNECTIONS_PROBE.set(probe);
    CONNECTIONS_WHILE_STREAMING.set(-1);
  }

  /** What the probe returned while the host streamed {@link #PROBED_FILE}. */
  static int connectionsWhileStreaming() {
    return CONNECTIONS_WHILE_STREAMING.get();
  }

  /** Records the probe once, as the host starts copying, and adds no bytes of its own. */
  private static final class ProbingInputStream extends InputStream {

    @Override
    public int read() {
      CONNECTIONS_WHILE_STREAMING.set(CONNECTIONS_PROBE.get().getAsInt());
      return -1;
    }
  }

  /** How many files the host has closed, across the tests sharing this fixture. */
  static int closedFiles() {
    return CLOSED_FILES.get();
  }

  private static final class FailingInputStream extends InputStream {

    @Override
    public int read() throws IOException {
      throw new IOException(BROKEN_FILE_FAILURE);
    }
  }

  /** Echo what the host handed them, or fail as the extension would. */
  private List<ExtensionOperation<NoConnectionSettings, ?, ?>> itemOperations() {
    return List.of(
        ExtensionOperation.<NoConnectionSettings, Void, Item>read(
            ExtensionMethod.GET,
            "/items/{name}",
            ExtensionBody.none(),
            ExtensionResponse.json(Item.class),
            (context, request) -> {
              var name = request.pathVariable("name");
              if (MISSING_ITEM.equals(name)) {
                throw new ConnectionExtensionException(
                    ExtensionFailure.NOT_FOUND, MISSING_ITEM_CODE, "No item " + name);
              }
              return new Item(name, null, context.sourceId(), context.actingUserId());
            }),
        ExtensionOperation.<NoConnectionSettings, ItemChange, Item>manage(
            ExtensionMethod.PUT,
            "/items/{name}",
            ExtensionBody.json(ItemChange.class),
            ExtensionResponse.json(Item.class),
            (context, request) ->
                new Item(
                    request.pathVariable("name"),
                    request.body().label(),
                    context.sourceId(),
                    context.actingUserId())),
        ExtensionOperation.<NoConnectionSettings, Void, Void>manage(
            ExtensionMethod.DELETE,
            "/items/{name}",
            ExtensionBody.none(),
            ExtensionResponse.none(),
            (context, request) -> null));
  }

  /** Keep records through the host's store. */
  private List<ExtensionOperation<NoConnectionSettings, ?, ?>> recordOperations() {
    return List.of(
        ExtensionOperation.<NoConnectionSettings, Void, RecordView>read(
            ExtensionMethod.GET,
            "/records/{key}",
            ExtensionBody.none(),
            ExtensionResponse.json(RecordView.class),
            (context, request) ->
                context
                    .records()
                    .get(COLLECTION, request.pathVariable("key"))
                    .map(RecordView::of)
                    .orElseThrow(
                        () ->
                            new ConnectionExtensionException(
                                ExtensionFailure.NOT_FOUND, MISSING_RECORD_CODE, "No record"))),
        ExtensionOperation.<NoConnectionSettings, Void, RecordList>read(
            ExtensionMethod.GET,
            "/records",
            ExtensionBody.none(),
            ExtensionResponse.json(RecordList.class),
            (context, request) ->
                new RecordList(
                    context.records().list(COLLECTION).stream().map(RecordView::of).toList())),
        ExtensionOperation.<NoConnectionSettings, RecordWrite, RecordView>manage(
            ExtensionMethod.PUT,
            "/records/{key}",
            ExtensionBody.json(RecordWrite.class),
            ExtensionResponse.json(RecordView.class),
            (context, request) ->
                RecordView.of(
                    context
                        .records()
                        .put(
                            COLLECTION,
                            request.pathVariable("key"),
                            request.body().document(),
                            request.body().expected()))),
        ExtensionOperation.<NoConnectionSettings, Void, Void>manage(
            ExtensionMethod.DELETE,
            "/records/{key}",
            ExtensionBody.none(),
            ExtensionResponse.none(),
            (context, request) -> {
              context.records().delete(COLLECTION, request.pathVariable("key"), expected(request));
              return null;
            }));
  }

  /** Keep the extension's secret entry through the host. */
  private List<ExtensionOperation<NoConnectionSettings, ?, ?>> secretOperations() {
    return List.of(
        ExtensionOperation.<NoConnectionSettings, SecretWrite, Void>manage(
            ExtensionMethod.PUT,
            "/secret",
            ExtensionBody.json(SecretWrite.class),
            ExtensionResponse.none(),
            (context, request) -> {
              context.secretEntry().replace(request.body().secrets());
              return null;
            }),
        ExtensionOperation.<NoConnectionSettings, Void, Void>manage(
            ExtensionMethod.DELETE,
            "/secret",
            ExtensionBody.none(),
            ExtensionResponse.none(),
            (context, request) -> {
              context.secretEntry().delete();
              return null;
            }),
        ExtensionOperation.<NoConnectionSettings, Void, SecretKeys>read(
            ExtensionMethod.GET,
            "/secret",
            ExtensionBody.none(),
            ExtensionResponse.json(SecretKeys.class),
            (context, request) ->
                new SecretKeys(context.secretEntry().read().keySet().stream().sorted().toList())));
  }

  /** Run the test's script, as an operation that changes things or as one that only reads. */
  private List<ExtensionOperation<NoConnectionSettings, ?, ?>> scriptOperations() {
    return List.of(
        ExtensionOperation.<NoConnectionSettings, Void, Item>manage(
            ExtensionMethod.POST,
            "/items/{name}/start",
            ExtensionBody.none(),
            ExtensionResponse.accepted(Item.class),
            (context, request) -> {
              script.run(context);
              return new Item(
                  request.pathVariable("name"), null, context.sourceId(), context.actingUserId());
            }),
        ExtensionOperation.<NoConnectionSettings, Void, Void>manage(
            ExtensionMethod.POST,
            "/script",
            ExtensionBody.none(),
            ExtensionResponse.none(),
            (context, request) -> {
              script.run(context);
              return null;
            }),
        ExtensionOperation.<NoConnectionSettings, Void, Void>read(
            ExtensionMethod.POST,
            "/read-script",
            ExtensionBody.none(),
            ExtensionResponse.none(),
            (context, request) -> {
              script.runReading(context);
              return null;
            }));
  }

  /** Records the call, then fails when this fixture stands for an extension whose release fails. */
  @Override
  public void afterConnectionDeleted(ConnectionExtensionContext<NoConnectionSettings> context)
      throws ConnectionExtensionException {
    probe.record(new DeleteHookProbe.Call(id, context.sourceId(), context.actingUserId()));
    probe.recordGroupKeys(
        context.objectGroups().listGroups().stream().map(ObjectGroup::key).toList());
    if (failsOnDelete) {
      throw new ConnectionExtensionException(
          ExtensionFailure.UPSTREAM_FAILURE, "The remote system refused the release");
    }
  }

  private static ExpectedRevision expected(ExtensionRequest<?> request) {
    var revision = request.query().get(REVISION_PARAMETER);
    return revision == null
        ? ExpectedRevision.any()
        : ExpectedRevision.of(Long.parseLong(revision.getFirst()));
  }

  record ItemChange(String label) {}

  record Item(String name, String label, UUID sourceId, UUID actingUserId) {}

  /**
   * @param create the record must not exist yet
   * @param revision the revision the record must be at, or null for whatever it is
   */
  record RecordWrite(Map<String, Object> document, boolean create, Long revision) {

    ExpectedRevision expected() {
      if (create) {
        return ExpectedRevision.absent();
      }
      return revision == null ? ExpectedRevision.any() : ExpectedRevision.of(revision);
    }
  }

  record RecordView(
      String key, Map<String, Object> document, long revision, UUID createdBy, UUID updatedBy) {

    static RecordView of(ConnectionRecord connectionRecord) {
      return new RecordView(
          connectionRecord.key(),
          connectionRecord.document(),
          connectionRecord.revision(),
          connectionRecord.createdBy(),
          connectionRecord.updatedBy());
    }
  }

  record RecordList(List<RecordView> records) {}

  record SecretWrite(Map<String, String> secrets) {}

  /** Only the names: the fixture never hands a secret back. */
  record SecretKeys(List<String> keys) {}
}
