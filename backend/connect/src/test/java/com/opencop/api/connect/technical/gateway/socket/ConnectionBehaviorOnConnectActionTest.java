// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import static com.opencop.api.connect.technical.gateway.resource.ConnectionResourceTestSupport.resources;
import static com.opencop.api.connect.technical.gateway.socket.OnConnectActionTestSupport.INTEGRATION_ID;
import static com.opencop.api.connect.technical.gateway.socket.OnConnectActionTestSupport.context;
import static com.opencop.api.connect.technical.gateway.socket.OnConnectActionTestSupport.noActionSupport;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.api.connect.business.connector.ConnectorCreationContext;
import com.opencop.api.connect.business.connector.ExtensionRecord;
import com.opencop.api.connect.ports.gateway.dataimport.ImportPublisher;
import com.opencop.api.connect.ports.gateway.hostrecord.HostRecordPublisher;
import com.opencop.api.connect.ports.usecase.connection.ConnectionWrites;
import com.opencop.api.connect.ports.usecase.file.ConnectionFileStores;
import com.opencop.api.connect.ports.usecase.media.ConnectionMediaStores;
import com.opencop.api.connect.ports.usecase.record.ExtensionRecords;
import com.opencop.api.connect.ports.usecase.task.TaskDispatch;
import com.opencop.api.connect.technical.gateway.capability.CapabilityTestSupport;
import com.opencop.api.connect.technical.gateway.resource.ChannelWrites;
import com.opencop.api.connect.technical.gateway.resource.ConnectionResourceSupport;
import com.opencop.api.connect.technical.gateway.resource.ConnectionResourceTestSupport;
import com.opencop.api.connect.technical.gateway.task.ConnectionTaskTestSupport;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan;
import com.opencop.core.sdk.business.model.integration.connection.extension.ConnectionRecord;
import com.opencop.core.sdk.business.model.integration.connection.settings.NoConnectionSettings;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.connection.spec.security.KeystoreRef;
import com.opencop.core.sdk.model.connection.spec.security.MtlsConfig;
import com.opencop.core.sdk.model.connection.spec.transport.TcpConfig;
import com.opencop.core.sdk.model.dataimport.ImportInstruction;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.ports.gateway.socket.ConnectorState;
import com.opencop.core.sdk.ports.integration.connection.ConnectionIngress;
import com.opencop.core.sdk.ports.integration.connection.GroupChangeReports;
import com.opencop.core.sdk.ports.integration.connection.behavior.action.OnConnectActionContext;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.TaskKind;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionRecords;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import com.opencop.core.sdk.ports.integration.connection.extension.ExtensionSecretEntry;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionRecords;
import com.opencop.core.sdk.ports.integration.connection.file.ConnectionFiles;
import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;
import com.opencop.core.sdk.technical.gateway.secrets.ExtensionSecretEntryPath;
import com.opencop.core.sdk.testing.integration.connection.behavior.ConnectionBehaviorRegistryFixture;
import com.opencop.core.sdk.testing.integration.connection.behavior.TestConnectionSchema;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubOnConnectAction;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubOnConnectBehavior;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler.Payload;
import java.io.ByteArrayInputStream;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.AbstractExecutorService;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.RunnableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.slf4j.LoggerFactory;

/** An integration's on-connect actions, run by the real runtime against a recorded socket. */
@Timeout(10)
class ConnectionBehaviorOnConnectActionTest {

  private static final UUID SOURCE_ID = UUID.fromString("7e2c4b1a-9d3f-4c5e-8a6b-1f2e3d4c5b6a");
  private static final TestConnectionSchema SCHEMA =
      new TestConnectionSchema(INTEGRATION_ID, 1, "Test", "Test integration");
  private static final Duration AWAIT = Duration.ofSeconds(2);
  private static final Duration SHORT_TIMEOUT = Duration.ofMillis(200);
  private static final Duration TIDYING_UP = Duration.ofMillis(100);
  private static final String EXTENSION_ID = "fixture-sync";
  private static final String COLLECTION = "entries";
  private static final Instant AT = Instant.parse("2026-10-19T12:00:00Z");
  private static final ExtensionRecord ALPHA = kept(EXTENSION_ID, "alpha");
  private static final ExtensionRecord BRAVO = kept(EXTENSION_ID, "bravo");

  private static final String OTHER_EXTENSION_ID = "other-extension";

  /** Work the stub task handler of the test integration runs. */
  private static final TaskKind<Payload> FETCH_FILE = StubTaskHandler.kind("fetch-file");

  private static final Payload PAYLOAD = new Payload("file-1", 1);

  private final ControllableScheduler scheduler = new ControllableScheduler();
  private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();
  private final RecordingRawSocketConnector raw = new RecordingRawSocketConnector(SOURCE_ID);
  private final Map<String, Map<String, String>> secrets = new ConcurrentHashMap<>();
  private final List<Published> published = new CopyOnWriteArrayList<>();
  private final ImportPublisher imports = mock(ImportPublisher.class);
  private final HostRecordPublisher hostRecords = mock(HostRecordPublisher.class);
  private final BlockingQueue<OnConnectActionContext<NoConnectionSettings>> runs =
      new LinkedBlockingQueue<>();
  private final CountDownLatch release = new CountDownLatch(1);
  private final Map<OnConnectActionContext<?>, List<String>> followedWhenRun =
      new ConcurrentHashMap<>();
  private final WritableConnectionFiles connectionFiles = mock(WritableConnectionFiles.class);
  private final ConnectionFileStores connectionFileStores = mock(ConnectionFileStores.class);
  private final ExtensionRecords extensionRecords = mock(ExtensionRecords.class);
  private final TaskDispatch taskDispatch = mock(TaskDispatch.class);
  private final ConnectionTasks dispatchedTasks = mock(ConnectionTasks.class);

  private record Published(UUID sourceId, byte[] payload) {}

  @BeforeEach
  void lendTheTestsFiles() {
    when(connectionFileStores.of(any(), any())).thenReturn(connectionFiles);
    when(taskDispatch.of(any(), any())).thenReturn(dispatchedTasks);
  }

  @AfterEach
  void shutDown() {
    release.countDown();
    executor.close();
    scheduler.shutdownNow();
  }

  @Test
  void runsTheActionsWhenTheConnectionConnectsWithItsRecords() throws Exception {
    var connector = openSession(plan(recordingAction("follow")), withRecords(ALPHA));

    connector.start();

    var run = nextRun();
    assertThat(run.sourceId()).isEqualTo(SOURCE_ID);
    assertThat(run.settings()).isEqualTo(NoConnectionSettings.INSTANCE);
    assertThat(followed(run)).containsExactly("alpha");
  }

  @Test
  void runsTheActionsAgainWhenTheConnectionReconnects() throws Exception {
    var plan = plan(recordingAction("follow"));
    openSession(plan, withRecords(ALPHA)).start();
    nextRun();
    raw.emitState(ConnectorState.DISCONNECTED);

    var reconnected = new RecordingRawSocketConnector(SOURCE_ID);
    runtime(noActionSupport(), recorded())
        .openSession(
            reconnected,
            withRecords(ALPHA),
            OnConnectActionTestSupport.keptPlan(),
            plan,
            NoConnectionSettings.INSTANCE)
        .start();

    assertThat(followed(nextRun())).containsExactly("alpha");
  }

  @Test
  void runsTheActionsAgainForChangedRecordsWithoutTouchingTheSocket() throws Exception {
    var connector = openSession(plan(recordingAction("follow")), withRecords(ALPHA));
    connector.start();
    nextRun();

    var followed = connector.followRecords(List.of(ALPHA, BRAVO));

    assertThat(followed).isTrue();
    assertThat(followed(nextRun())).containsExactly("alpha", "bravo");
    assertThat(raw.state()).isEqualTo(ConnectorState.CONNECTED);
  }

  /** Settings and records changed together run the actions once: the new plan's, for both. */
  @Test
  void aNewPlanAndNewRecordsTogetherRunOnlyTheNewPlansActionsOnce() throws Exception {
    var newRuns = new LinkedBlockingQueue<OnConnectActionContext<NoConnectionSettings>>();
    var connector = openSession(plan(recordingAction("old")), withRecords(ALPHA));
    connector.start();
    nextRun();

    connector.applyPlan(
        plan(
            new StubOnConnectAction(
                    SCHEMA,
                    "new",
                    context -> {
                      followedWhenRun.put(context, keys(context));
                      newRuns.add(context);
                    })
                .readingRecordsOf(EXTENSION_ID)),
        NoConnectionSettings.INSTANCE,
        List.of(BRAVO));

    var run = newRuns.poll(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
    assertThat(run).isNotNull();
    assertThat(followed(run)).containsExactly("bravo");
    assertThat(newRuns.poll(200, TimeUnit.MILLISECONDS)).isNull();
    assertThat(runs.poll(200, TimeUnit.MILLISECONDS)).isNull();
  }

  @Test
  void sendsNoOnConnectMessageAgainForChangedRecords() throws Exception {
    var plan =
        ConnectionBehaviorRegistryFixture.registryFor(
                SCHEMA,
                new StubOnConnectBehavior(SCHEMA, "message", (_, _) -> new byte[] {1}),
                recordingAction("follow"))
            .planFor(SCHEMA, NoConnectionSettings.INSTANCE);
    var connector = openSession(plan, withRecords(ALPHA));
    connector.start();
    assertThat(raw.awaitSentCount(1, AWAIT)).isTrue();
    nextRun();

    connector.followRecords(List.of(BRAVO));

    assertThat(followed(nextRun())).containsExactly("bravo");
    assertThat(raw.sentPayloads()).hasSize(1);
  }

  @Test
  void runsNothingAgainForTheSameRecords() throws Exception {
    var connector = openSession(plan(recordingAction("follow")), withRecords(ALPHA));
    connector.start();
    nextRun();

    var followed = connector.followRecords(List.of(ALPHA));

    assertThat(followed).isFalse();
    assertThat(runs.poll(200, TimeUnit.MILLISECONDS)).isNull();
  }

  @Test
  void runsNoActionBeforeTheConnectionConnects() throws Exception {
    var plan = plan(recordingAction("follow"));
    var connector = openSession(plan, withRecords(ALPHA));

    connector.followRecords(List.of(BRAVO));

    assertThat(runs.poll(200, TimeUnit.MILLISECONDS)).isNull();
    connector.start();
    assertThat(followed(nextRun())).containsExactly("bravo");
  }

  @Test
  void runsTheActionsInPlanOrderApartFromTheOnConnectMessages() throws Exception {
    var order = new CopyOnWriteArrayList<String>();
    var plan =
        ConnectionBehaviorRegistryFixture.registryFor(
                SCHEMA,
                new StubOnConnectAction(SCHEMA, "second", 2, () -> true, _ -> order.add("second"))
                    .readingRecordsOf(EXTENSION_ID),
                new StubOnConnectBehavior(SCHEMA, "message", (_, _) -> new byte[] {1}),
                new StubOnConnectAction(SCHEMA, "first", 1, () -> true, _ -> order.add("first"))
                    .readingRecordsOf(EXTENSION_ID))
            .planFor(SCHEMA, NoConnectionSettings.INSTANCE);
    var connector = openSession(plan, withRecords());

    connector.start();

    assertThat(raw.awaitSentCount(1, AWAIT)).isTrue();
    awaitSize(order, 2);
    assertThat(order).containsExactly("first", "second");
  }

  @Test
  void publishesUnderTheConnectionWhateverThePayloadHolds() throws Exception {
    var payload = new byte[] {7, 8};
    var connector =
        openSession(
            plan(
                new StubOnConnectAction(
                        SCHEMA,
                        "fetch",
                        context -> {
                          context.ingress().publish(payload);
                          runs.add(context);
                        })
                    .readingRecordsOf(EXTENSION_ID)),
            withRecords());

    connector.start();

    nextRun();
    assertThat(published)
        .singleElement()
        .satisfies(
            message -> {
              assertThat(message.sourceId()).isEqualTo(SOURCE_ID);
              assertThat(message.payload()).isEqualTo(payload);
            });
  }

  /** As its Group Changes are, so the Processor records them only while it is bound to it. */
  @Test
  void changesGroupsByImportUnderTheConnectionAsItsIntegration() throws Exception {
    var importId = UUID.fromString("00000000-0000-4000-8000-000000000101");
    var connector =
        openSession(
            plan(
                new StubOnConnectAction(
                        SCHEMA,
                        "follow",
                        context -> {
                          context.importGroupChanges().join(importId, "alpha");
                          runs.add(context);
                        })
                    .readingRecordsOf(EXTENSION_ID)),
            withRecords());

    connector.start();

    nextRun();
    verify(hostRecords)
        .instruct(SOURCE_ID, ImportInstruction.join(importId, "alpha", INTEGRATION_ID));
    assertThat(published).isEmpty();
  }

  @Test
  void reportsGroupChangesUnderTheConnectionApartFromWhatItPublishes() throws Exception {
    var changes = List.of(GroupChange.retire("alpha"));
    var connector =
        openSession(
            plan(
                new StubOnConnectAction(
                        SCHEMA,
                        "follow",
                        context -> {
                          context.groupChanges().report(changes);
                          runs.add(context);
                        })
                    .readingRecordsOf(EXTENSION_ID)),
            withRecords());

    connector.start();

    nextRun();
    verify(hostRecords).reportGroupChanges(SOURCE_ID, INTEGRATION_ID, changes);
    assertThat(published).isEmpty();
  }

  @Test
  void readsOnlyItsOwnIntegrationsExtensionEntryOnThisConnection() throws Exception {
    secrets.put(
        ExtensionSecretEntryPath.of(SOURCE_ID, INTEGRATION_ID, EXTENSION_ID),
        Map.of("password", "own"));
    secrets.put(
        ExtensionSecretEntryPath.of(UUID.randomUUID(), INTEGRATION_ID, EXTENSION_ID),
        Map.of("password", "another connection's"));
    var connector = openSession(plan(recordingActionHeldOpen("follow")), withRecords());
    connector.start();
    var run = nextRun();

    var entry = run.secretEntry(EXTENSION_ID).read();

    assertThat(entry).containsExactly(Map.entry("password", "own"));
    assertThatThrownBy(() -> entry.put("password", "changed"))
        .isInstanceOf(UnsupportedOperationException.class);
    assertThat(run.secretEntry(OTHER_EXTENSION_ID).read()).isEmpty();
    assertThatIllegalArgumentException().isThrownBy(() -> run.secretEntry("../client"));
  }

  @Test
  void givesTheActionItsSetupAndReadsOnlyTheSecretsThatSetupReferences() throws Exception {
    var clientRef = "opencop/shared/connect/" + SOURCE_ID + "/generation/client";
    var mtls = new MtlsConfig(null, null, false, null, new KeystoreRef(clientRef, "PKCS12"));
    var spec = new ConnectionSpec(new TcpConfig("127.0.0.1", 8089, 3000, 1000, true, null, mtls));
    secrets.put(clientRef, Map.of("b64", "client", "password", "secret"));
    var elsewhere = "opencop/shared/connect/" + UUID.randomUUID() + "/generation/client";
    secrets.put(elsewhere, Map.of("b64", "another connection's"));
    var context =
        new ConnectorCreationContext(
            SOURCE_ID, spec, context(SOURCE_ID).integration(), Optional.empty(), List.of());
    openSession(plan(recordingActionHeldOpen("follow")), context).start();

    var run = nextRun();

    assertThat(run.setup()).isEqualTo(spec);
    assertThat(run.setupSecrets().read(clientRef)).containsEntry("b64", "client");
    assertThat(run.setupSecrets().read(elsewhere)).isNull();
  }

  /** A declared extension's records as the run started with them; the type offers no write. */
  @Test
  void readsItsDeclaredExtensionsRecordsAsTheRunStartedWithThem() throws Exception {
    var others = kept(OTHER_EXTENSION_ID, "charlie");
    openSession(plan(recordingActionHeldOpen("follow")), withRecords(ALPHA, others)).start();

    var run = nextRun();
    var records = run.records(EXTENSION_ID);

    assertThat(records.list(COLLECTION)).containsExactly(ALPHA.stored());
    assertThat(records.get(COLLECTION, "alpha")).contains(ALPHA.stored());
    assertThat(records.get(COLLECTION, "charlie")).isEmpty();
    assertThatIllegalArgumentException().isThrownBy(() -> run.records("../client"));
    verifyNoInteractions(extensionRecords);
  }

  /** What the action does not declare it reads is read when asked for, and drives no run. */
  @Test
  void readsAnyOtherExtensionsRecordsWhenAsked() throws Exception {
    var otherRecords = mock(WritableConnectionRecords.class);
    when(extensionRecords.of(SOURCE_ID, context(SOURCE_ID).integration(), OTHER_EXTENSION_ID))
        .thenReturn(otherRecords);
    when(otherRecords.list(COLLECTION)).thenReturn(List.of(ALPHA.stored()));
    openSession(plan(recordingActionHeldOpen("follow")), withRecords()).start();

    var run = nextRun();

    assertThat(run.records(OTHER_EXTENSION_ID).list(COLLECTION)).containsExactly(ALPHA.stored());
  }

  @Test
  void readsItsIntegrationsFilesOnTheConnection() throws Exception {
    var fileId = UUID.randomUUID();
    var content = new ByteArrayInputStream(new byte[] {1});
    when(connectionFiles.open(fileId)).thenReturn(content);
    openSession(plan(recordingActionHeldOpen("follow")), withRecords()).start();

    var run = nextRun();

    assertThat(run.files().open(fileId)).isSameAs(content);
    verify(connectionFileStores).of(SOURCE_ID, context(SOURCE_ID).integration().integrationId());
  }

  @Test
  void dispatchesATaskForItsConnectionAndIntegration() throws Exception {
    openSession(plan(recordingActionHeldOpen("follow")), withRecords()).start();
    var run = nextRun();

    run.tasks().dispatch(FETCH_FILE, PAYLOAD);

    verify(taskDispatch).of(SOURCE_ID, context(SOURCE_ID).integration().integrationId());
    verify(dispatchedTasks).dispatch(FETCH_FILE, PAYLOAD);
  }

  @Test
  void aFailingActionIsRetriedOnTheNextTriggerWhileTheSocketStaysOpen() throws Exception {
    var attempts = new AtomicInteger();
    var failing =
        new StubOnConnectAction(
                SCHEMA,
                "failing",
                context -> {
                  recordRun(context);
                  if (attempts.incrementAndGet() == 1) {
                    throw new IllegalStateException("upstream refused");
                  }
                })
            .readingRecordsOf(EXTENSION_ID);
    var plan = plan(failing);
    var connector = openSession(plan, withRecords(ALPHA));
    connector.start();
    nextRun();

    connector.followRecords(List.of(BRAVO));

    assertThat(followed(nextRun())).containsExactly("bravo");
    assertThat(attempts).hasValue(2);
    assertThat(connector.state()).isEqualTo(ConnectorState.CONNECTED);
  }

  @Test
  void aFailureRepeatedAcrossReconnectsLogsItsStackTraceOnceAndItsRecoveryOnce() throws Exception {
    var attempts = new AtomicInteger();
    var flaky =
        new StubOnConnectAction(
                SCHEMA,
                "flaky",
                context -> {
                  runs.add(context);
                  if (attempts.incrementAndGet() <= 2) {
                    throw new IllegalStateException("upstream refused");
                  }
                })
            .readingRecordsOf(EXTENSION_ID);
    var plan = plan(flaky);
    var runtime = runtime(noActionSupport(), recorded());
    var logger = (Logger) LoggerFactory.getLogger(OnConnectActionLane.class);
    var previousLevel = logger.getLevel();
    var appender = new ListAppender<ILoggingEvent>();
    appender.start();
    logger.setLevel(Level.INFO);
    logger.addAppender(appender);
    try {
      var first = raw;
      runtime
          .openSession(
              first,
              withRecords(ALPHA),
              OnConnectActionTestSupport.keptPlan(),
              plan,
              NoConnectionSettings.INSTANCE)
          .start();
      nextRun();
      awaitLogEvents(appender, 1);
      first.emitState(ConnectorState.DISCONNECTED);
      var second = new RecordingRawSocketConnector(SOURCE_ID);
      runtime
          .openSession(
              second,
              withRecords(ALPHA),
              OnConnectActionTestSupport.keptPlan(),
              plan,
              NoConnectionSettings.INSTANCE)
          .start();
      nextRun();
      awaitLogEvents(appender, 2);
      second.emitState(ConnectorState.DISCONNECTED);
      runtime
          .openSession(
              new RecordingRawSocketConnector(SOURCE_ID),
              withRecords(ALPHA),
              OnConnectActionTestSupport.keptPlan(),
              plan,
              NoConnectionSettings.INSTANCE)
          .start();
      nextRun();
      awaitLogEvents(appender, 3);
    } finally {
      logger.detachAppender(appender);
      logger.setLevel(previousLevel);
    }

    var events = appender.list;
    assertThat(events.get(0).getLevel()).isEqualTo(Level.WARN);
    assertThat(events.get(0).getThrowableProxy()).isNotNull();
    assertThat(events.get(1).getLevel()).isEqualTo(Level.WARN);
    assertThat(events.get(1).getThrowableProxy()).isNull();
    assertThat(events.get(1).getFormattedMessage()).contains("failed again", "upstream refused");
    assertThat(events.get(2).getLevel()).isEqualTo(Level.INFO);
    assertThat(events.get(2).getFormattedMessage()).contains("succeeded again");
  }

  /**
   * The connection closing stops the action in progress: it was stopped, so it neither warns nor
   * counts as failing, and the next real failure logs its stack trace as a first one.
   */
  @Test
  void anActionStoppedByTheHostIsNeitherFailedNorWarnedAbout() throws Exception {
    var attempts = new AtomicInteger();
    var stoppedThenFailing =
        new StubOnConnectAction(
                SCHEMA,
                "stopped-then-failing",
                context -> {
                  runs.add(context);
                  if (attempts.incrementAndGet() == 1) {
                    release.await();
                  }
                  throw new IllegalStateException("upstream refused");
                })
            .readingRecordsOf(EXTENSION_ID);
    var plan = plan(stoppedThenFailing);
    var runtime = runtime(noActionSupport(), recorded());
    var logger = (Logger) LoggerFactory.getLogger(OnConnectActionLane.class);
    var previousLevel = logger.getLevel();
    var appender = new ListAppender<ILoggingEvent>();
    appender.start();
    logger.setLevel(Level.DEBUG);
    logger.addAppender(appender);
    try {
      var first = raw;
      runtime
          .openSession(
              first,
              withRecords(ALPHA),
              OnConnectActionTestSupport.keptPlan(),
              plan,
              NoConnectionSettings.INSTANCE)
          .start();
      nextRun();
      first.emitState(ConnectorState.DISCONNECTED);
      awaitLogEvents(appender, 1);
      runtime
          .openSession(
              new RecordingRawSocketConnector(SOURCE_ID),
              withRecords(ALPHA),
              OnConnectActionTestSupport.keptPlan(),
              plan,
              NoConnectionSettings.INSTANCE)
          .start();
      nextRun();
      awaitLogEvents(appender, 2);
    } finally {
      logger.detachAppender(appender);
      logger.setLevel(previousLevel);
    }

    var events = appender.list;
    assertThat(events.get(0).getLevel()).isEqualTo(Level.DEBUG);
    assertThat(events.get(0).getFormattedMessage()).contains("was stopped");
    assertThat(events.get(1).getLevel()).isEqualTo(Level.WARN);
    assertThat(events.get(1).getThrowableProxy()).isNotNull();
    assertThat(events.get(1).getFormattedMessage()).doesNotContain("failed again");
  }

  @Test
  void aConnectionReleasedFromThisRuntimeLogsItsNextFailureWithItsStackTraceAgain()
      throws Exception {
    var failing =
        new StubOnConnectAction(
                SCHEMA,
                "failing",
                context -> {
                  runs.add(context);
                  throw new IllegalStateException("upstream refused");
                })
            .readingRecordsOf(EXTENSION_ID);
    var plan = plan(failing);
    var runtime = runtime(noActionSupport(), recorded());
    var logger = (Logger) LoggerFactory.getLogger(OnConnectActionLane.class);
    var previousLevel = logger.getLevel();
    var appender = new ListAppender<ILoggingEvent>();
    appender.start();
    logger.setLevel(Level.INFO);
    logger.addAppender(appender);
    try {
      var first = raw;
      runtime
          .openSession(
              first,
              withRecords(ALPHA),
              OnConnectActionTestSupport.keptPlan(),
              plan,
              NoConnectionSettings.INSTANCE)
          .start();
      nextRun();
      awaitLogEvents(appender, 1);
      first.emitState(ConnectorState.DISCONNECTED);
      runtime.release(SOURCE_ID);
      runtime
          .openSession(
              new RecordingRawSocketConnector(SOURCE_ID),
              withRecords(ALPHA),
              OnConnectActionTestSupport.keptPlan(),
              plan,
              NoConnectionSettings.INSTANCE)
          .start();
      nextRun();
      awaitLogEvents(appender, 2);
    } finally {
      logger.detachAppender(appender);
      logger.setLevel(previousLevel);
    }

    var events = appender.list;
    assertThat(events.get(0).getThrowableProxy()).isNotNull();
    assertThat(events.get(1).getThrowableProxy()).isNotNull();
    assertThat(events.get(1).getFormattedMessage()).doesNotContain("failed again");
  }

  /** Waits for the lane to log, which it does just after the action returns or throws. */
  private static void awaitLogEvents(ListAppender<ILoggingEvent> appender, int count)
      throws InterruptedException {
    var deadline = System.nanoTime() + AWAIT.toNanos();
    while (appender.list.size() < count && System.nanoTime() < deadline) {
      Thread.sleep(10);
    }
    assertThat(appender.list).hasSizeGreaterThanOrEqualTo(count);
  }

  @Test
  void aBrokenActionNeverClosesTheConnection() throws Exception {
    var broken =
        new StubOnConnectAction(
                SCHEMA,
                "broken",
                context -> {
                  runs.add(context);
                  throw new AssertionError("broken integration");
                })
            .readingRecordsOf(EXTENSION_ID);
    var connector = openSession(plan(broken), withRecords());

    connector.start();

    nextRun();
    assertThat(runs.poll(200, TimeUnit.MILLISECONDS)).isNull();
    assertThat(connector.state()).isEqualTo(ConnectorState.CONNECTED);
  }

  @Test
  void aSlowActionIsAbandonedAtTheTimeoutAndTheNextOneStillRuns() throws Exception {
    var interrupted = new CountDownLatch(1);
    var slow =
        new StubOnConnectAction(
                SCHEMA,
                "slow",
                1,
                () -> true,
                _ -> {
                  try {
                    release.await();
                  } catch (InterruptedException _) {
                    interrupted.countDown();
                  }
                })
            .readingRecordsOf(EXTENSION_ID);
    var plan =
        ConnectionBehaviorRegistryFixture.registryFor(
                SCHEMA,
                slow,
                new StubOnConnectAction(SCHEMA, "next", 2, () -> true, runs::add)
                    .readingRecordsOf(EXTENSION_ID))
            .planFor(SCHEMA, NoConnectionSettings.INSTANCE);
    var connector =
        runtime(
                new OnConnectActionSupport(
                    SHORT_TIMEOUT, SHORT_TIMEOUT, CapabilityTestSupport.invocation()),
                resources(_ -> null, (_, _) -> {}, mock(HostRecordPublisher.class)))
            .openSession(
                raw,
                context(SOURCE_ID),
                OnConnectActionTestSupport.keptPlan(),
                plan,
                NoConnectionSettings.INSTANCE);

    connector.start();

    assertThat(nextRun()).isNotNull();
    assertThat(interrupted.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
    assertThat(connector.state()).isEqualTo(ConnectorState.CONNECTED);
  }

  /** The next action never runs beside one interrupted at its time limit that is stopping. */
  @Test
  void anActionPastItsTimeLimitIsGivenTheGraceToStopBeforeTheNextOneRuns() throws Exception {
    var order = new CopyOnWriteArrayList<String>();
    var slow =
        new StubOnConnectAction(
                SCHEMA,
                "slow",
                1,
                () -> true,
                _ -> {
                  try {
                    release.await();
                  } catch (InterruptedException _) {
                    Thread.sleep(TIDYING_UP);
                    order.add("slow stopped");
                  }
                })
            .readingRecordsOf(EXTENSION_ID);
    var next =
        new StubOnConnectAction(
                SCHEMA,
                "next",
                2,
                () -> true,
                context -> {
                  order.add("next ran");
                  runs.add(context);
                })
            .readingRecordsOf(EXTENSION_ID);
    var plan =
        ConnectionBehaviorRegistryFixture.registryFor(SCHEMA, slow, next)
            .planFor(SCHEMA, NoConnectionSettings.INSTANCE);
    var connector =
        runtime(
                new OnConnectActionSupport(
                    SHORT_TIMEOUT, SHORT_TIMEOUT, CapabilityTestSupport.invocation()),
                resources(_ -> null, (_, _) -> {}, mock(HostRecordPublisher.class)))
            .openSession(
                raw,
                context(SOURCE_ID),
                OnConnectActionTestSupport.keptPlan(),
                plan,
                NoConnectionSettings.INSTANCE);

    connector.start();

    assertThat(nextRun()).isNotNull();
    assertThat(order).containsExactly("slow stopped", "next ran");
  }

  /**
   * A superseded action is waited for one grace at most, not its whole time limit: past it, the
   * later run acts beside an action that ignored its interruption, which can no longer act through
   * the host.
   */
  @Test
  void aLaterRunStartsOnceTheGracePassesBesideAnActionIgnoringItsInterruption() throws Exception {
    var entered = new CountDownLatch(1);
    var stillRunning = new AtomicBoolean();
    var action =
        new StubOnConnectAction(
                SCHEMA,
                "follow",
                Duration.ofMinutes(1),
                context -> {
                  if (!followed(context).contains("alpha")) {
                    recordRun(context);
                    return;
                  }
                  stillRunning.set(true);
                  entered.countDown();
                  while (release.getCount() > 0) {
                    try {
                      release.await();
                    } catch (InterruptedException _) {
                      // Goes on regardless.
                    }
                  }
                  stillRunning.set(false);
                })
            .readingRecordsOf(EXTENSION_ID);
    var connector =
        runtime(
                new OnConnectActionSupport(
                    SHORT_TIMEOUT, Duration.ofMinutes(2), CapabilityTestSupport.invocation()),
                recorded())
            .openSession(
                raw,
                withRecords(ALPHA),
                OnConnectActionTestSupport.keptPlan(),
                plan(action),
                NoConnectionSettings.INSTANCE);
    connector.start();
    assertThat(entered.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    connector.followRecords(List.of(BRAVO));

    assertThat(followed(nextRun())).containsExactly("bravo");
    assertThat(stillRunning).isTrue();
    release.countDown();
  }

  /**
   * An action that ignores the interruption at its timeout keeps running, but its context is
   * revoked: it can no longer publish under the connection or read its secrets.
   */
  @Test
  void anActionPastItsTimeoutCanNoLongerPublishThroughItsContext() throws Exception {
    var goOn = new CountDownLatch(1);
    var refused = new LinkedBlockingQueue<IllegalStateException>();
    var connector =
        runtime(
                new OnConnectActionSupport(
                    SHORT_TIMEOUT, SHORT_TIMEOUT, CapabilityTestSupport.invocation()),
                resources(
                    secrets::get,
                    (sourceId, payload) -> published.add(new Published(sourceId, payload)),
                    hostRecords))
            .openSession(
                raw,
                context(SOURCE_ID),
                OnConnectActionTestSupport.keptPlan(),
                plan(publishingOnceLetGo(goOn, refused)),
                NoConnectionSettings.INSTANCE);
    connector.start();
    var run = nextRun();

    letGoOnceRevoked(run, goOn);

    assertThat(refused.poll(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isNotNull();
    assertThat(published).isEmpty();
    var setupSecrets = run.setupSecrets();
    assertThatThrownBy(() -> setupSecrets.read("any")).isInstanceOf(IllegalStateException.class);
    var changes = List.of(GroupChange.retire("alpha"));
    var groupChanges = run.groupChanges();
    assertThatThrownBy(() -> groupChanges.report(changes))
        .isInstanceOf(IllegalStateException.class);
    verifyNoInteractions(hostRecords);
    var files = run.files();
    var fileId = UUID.randomUUID();
    assertThatThrownBy(() -> files.open(fileId)).isInstanceOf(IllegalStateException.class);
    var records = run.records(EXTENSION_ID);
    assertThatThrownBy(() -> records.list(COLLECTION)).isInstanceOf(IllegalStateException.class);
    var tasks = run.tasks();
    assertThatThrownBy(() -> tasks.dispatch(FETCH_FILE, PAYLOAD))
        .isInstanceOf(IllegalStateException.class);
    verifyNoInteractions(dispatchedTasks);
  }

  /** What a run was lent, kept past its end, refuses once the run ended. */
  @Test
  void whatARunWasLentRefusesOnceItEnded() throws Exception {
    var lent = new LinkedBlockingQueue<LentFacilities>();
    openSession(
            plan(
                new StubOnConnectAction(
                        SCHEMA,
                        "follow",
                        context ->
                            lent.add(
                                new LentFacilities(
                                    context.records(EXTENSION_ID),
                                    context.files(),
                                    context.secretEntry(EXTENSION_ID),
                                    context.ingress(),
                                    context.groupChanges(),
                                    context.tasks())))
                    .readingRecordsOf(EXTENSION_ID)),
            withRecords(ALPHA))
        .start();
    var kept = lent.poll(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
    assertThat(kept).isNotNull();

    awaitRefusal(() -> kept.secretEntry().read());

    assertThatIllegalStateException().isThrownBy(() -> kept.records().list(COLLECTION));
    var fileId = UUID.randomUUID();
    assertThatIllegalStateException().isThrownBy(() -> kept.files().open(fileId));
    assertThatIllegalStateException().isThrownBy(() -> kept.ingress().publish(new byte[] {1}));
    var changes = List.of(GroupChange.retire("alpha"));
    assertThatIllegalStateException().isThrownBy(() -> kept.groupChanges().report(changes));
    assertThatIllegalStateException().isThrownBy(() -> kept.tasks().dispatch(FETCH_FILE, PAYLOAD));
    assertThat(published).isEmpty();
    verifyNoInteractions(hostRecords, dispatchedTasks);
  }

  private record LentFacilities(
      ConnectionRecords records,
      ConnectionFiles files,
      ExtensionSecretEntry secretEntry,
      ConnectionIngress ingress,
      GroupChangeReports groupChanges,
      ConnectionTasks tasks) {}

  /** Waits until the call is refused, as it is once the run it was lent for ended. */
  private static void awaitRefusal(Runnable call) throws InterruptedException {
    var deadline = System.nanoTime() + AWAIT.toNanos();
    while (System.nanoTime() < deadline) {
      try {
        call.run();
      } catch (IllegalStateException _) {
        return;
      }
      Thread.sleep(10);
    }
    throw new AssertionError("The run's lease was never revoked");
  }

  /** Closing the connection revokes the context of an action that ignores the interruption. */
  @Test
  void anActionStillRunningAfterItsConnectionClosedCanNoLongerPublish() throws Exception {
    var goOn = new CountDownLatch(1);
    var refused = new LinkedBlockingQueue<IllegalStateException>();
    var connector = openSession(plan(publishingOnceLetGo(goOn, refused)), withRecords(ALPHA));
    connector.start();
    var run = nextRun();

    connector.stop();
    letGoOnceRevoked(run, goOn);

    assertThat(refused.poll(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isNotNull();
    assertThat(published).isEmpty();
  }

  /**
   * A superseded action that ignores the interruption still holds the next run back, but can no
   * longer act for the connection while it stops.
   */
  @Test
  void aSupersededActionCanNoLongerPublishWhileItStops() throws Exception {
    var goOn = new CountDownLatch(1);
    var refused = new LinkedBlockingQueue<IllegalStateException>();
    var connector = openSession(plan(publishingOnceLetGo(goOn, refused)), withRecords(ALPHA));
    connector.start();
    var run = nextRun();

    connector.followRecords(List.of(BRAVO));
    letGoOnceRevoked(run, goOn);

    assertThat(refused.poll(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isNotNull();
    assertThat(followed(nextRun())).containsExactly("bravo");
    assertThat(published).isEmpty();
  }

  @Test
  void anActionDeclaringALongerTimeLimitRunsPastTheDefault() throws Exception {
    var interrupted = new CountDownLatch(1);
    var patient =
        new StubOnConnectAction(
                SCHEMA,
                "patient",
                Duration.ofSeconds(5),
                context -> {
                  try {
                    Thread.sleep(SHORT_TIMEOUT.multipliedBy(3));
                    runs.add(context);
                  } catch (InterruptedException _) {
                    interrupted.countDown();
                  }
                })
            .readingRecordsOf(EXTENSION_ID);
    var plan =
        ConnectionBehaviorRegistryFixture.registryFor(SCHEMA, patient)
            .planFor(SCHEMA, NoConnectionSettings.INSTANCE);
    var connector =
        runtime(
                new OnConnectActionSupport(
                    SHORT_TIMEOUT, Duration.ofSeconds(10), CapabilityTestSupport.invocation()),
                resources(_ -> null, (_, _) -> {}, mock(HostRecordPublisher.class)))
            .openSession(
                raw,
                context(SOURCE_ID),
                OnConnectActionTestSupport.keptPlan(),
                plan,
                NoConnectionSettings.INSTANCE);

    connector.start();

    assertThat(nextRun()).isNotNull();
    assertThat(interrupted.getCount()).isOne();
  }

  @Test
  void aDeclaredTimeLimitAboveTheMaximumIsCutToIt() throws Exception {
    var interrupted = new CountDownLatch(1);
    var greedy =
        new StubOnConnectAction(
                SCHEMA,
                "greedy",
                Duration.ofHours(1),
                _ -> {
                  try {
                    release.await();
                  } catch (InterruptedException _) {
                    interrupted.countDown();
                  }
                })
            .readingRecordsOf(EXTENSION_ID);
    var plan =
        ConnectionBehaviorRegistryFixture.registryFor(SCHEMA, greedy)
            .planFor(SCHEMA, NoConnectionSettings.INSTANCE);
    var connector =
        runtime(
                new OnConnectActionSupport(
                    SHORT_TIMEOUT, SHORT_TIMEOUT, CapabilityTestSupport.invocation()),
                resources(_ -> null, (_, _) -> {}, mock(HostRecordPublisher.class)))
            .openSession(
                raw,
                context(SOURCE_ID),
                OnConnectActionTestSupport.keptPlan(),
                plan,
                NoConnectionSettings.INSTANCE);

    connector.start();

    assertThat(interrupted.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
  }

  @Test
  void aLaterRunInterruptsTheActionInProgressAndStartsOnceItStopped() throws Exception {
    var entered = new CountDownLatch(1);
    var interrupted = new CountDownLatch(1);
    var running = new AtomicInteger();
    var overlapped = new AtomicInteger();
    var action =
        new StubOnConnectAction(
                SCHEMA,
                "follow",
                context -> {
                  if (running.incrementAndGet() > 1) {
                    overlapped.incrementAndGet();
                  }
                  try {
                    if (followed(context).contains("alpha")) {
                      entered.countDown();
                      release.await();
                    }
                    recordRun(context);
                  } catch (InterruptedException stale) {
                    interrupted.countDown();
                    throw stale;
                  } finally {
                    running.decrementAndGet();
                  }
                })
            .readingRecordsOf(EXTENSION_ID);
    var connector = openSession(plan(action), withRecords(ALPHA));
    connector.start();
    assertThat(entered.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    connector.followRecords(List.of(BRAVO));

    assertThat(interrupted.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
    assertThat(followed(nextRun())).containsExactly("bravo");
    assertThat(runs.poll(200, TimeUnit.MILLISECONDS)).isNull();
    assertThat(overlapped).hasValue(0);
  }

  /** An action that ignores being superseded still holds the next run back until it stops. */
  @Test
  void aLaterRunWaitsForAnActionThatFinishesDespiteTheInterruption() throws Exception {
    var entered = new CountDownLatch(1);
    var finishing = new CountDownLatch(1);
    var running = new AtomicInteger();
    var overlapped = new AtomicInteger();
    var action =
        new StubOnConnectAction(
                SCHEMA,
                "follow",
                context -> {
                  if (running.incrementAndGet() > 1) {
                    overlapped.incrementAndGet();
                  }
                  var keys = followed(context);
                  try {
                    if (keys.contains("alpha")) {
                      entered.countDown();
                      finishing.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
                    }
                  } catch (InterruptedException _) {
                    // Finishes what it was doing despite the interruption.
                    Thread.sleep(100);
                  } finally {
                    running.decrementAndGet();
                  }
                  recordRun(context, keys);
                })
            .readingRecordsOf(EXTENSION_ID);
    var connector = openSession(plan(action), withRecords(ALPHA));
    connector.start();
    assertThat(entered.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    connector.followRecords(List.of(BRAVO));

    assertThat(followed(nextRun())).containsExactly("alpha");
    assertThat(followed(nextRun())).containsExactly("bravo");
    assertThat(overlapped).hasValue(0);
  }

  /** Connect shutting down interrupts the runs on its executor: they attempt no further action. */
  @Test
  void aRunInterruptedAsConnectShutsDownAttemptsNoFurtherAction() throws Exception {
    var entered = new CountDownLatch(1);
    var interrupted = new CountDownLatch(1);
    var first =
        new StubOnConnectAction(
                SCHEMA,
                "first",
                1,
                () -> true,
                _ -> {
                  entered.countDown();
                  try {
                    release.await();
                  } catch (InterruptedException e) {
                    interrupted.countDown();
                    throw e;
                  }
                })
            .readingRecordsOf(EXTENSION_ID);
    var second =
        new StubOnConnectAction(SCHEMA, "second", 2, () -> true, runs::add)
            .readingRecordsOf(EXTENSION_ID);
    var plan =
        ConnectionBehaviorRegistryFixture.registryFor(SCHEMA, first, second)
            .planFor(SCHEMA, NoConnectionSettings.INSTANCE);
    var shuttingDown = Executors.newVirtualThreadPerTaskExecutor();
    openSession(plan, withRecords(ALPHA), shuttingDown).start();
    assertThat(entered.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    shuttingDown.shutdownNow();

    assertThat(interrupted.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
    assertThat(runs.poll(200, TimeUnit.MILLISECONDS)).isNull();
  }

  @Test
  void closingTheConnectionInterruptsTheActionInProgress() throws Exception {
    var entered = new CountDownLatch(1);
    var interrupted = new CountDownLatch(1);
    var action =
        new StubOnConnectAction(
                SCHEMA,
                "follow",
                _ -> {
                  entered.countDown();
                  try {
                    release.await();
                  } catch (InterruptedException _) {
                    interrupted.countDown();
                  }
                })
            .readingRecordsOf(EXTENSION_ID);
    var connector = openSession(plan(action), withRecords());
    connector.start();
    assertThat(entered.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    connector.stop();

    assertThat(interrupted.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
  }

  @Test
  void closingTheConnectionAlsoInterruptsASupersededActionStillInProgress() throws Exception {
    var entered = new CountDownLatch(1);
    var interrupted = new CountDownLatch(1);
    var action =
        new StubOnConnectAction(
                SCHEMA,
                "follow",
                context -> {
                  if (!followed(context).contains("alpha")) {
                    return;
                  }
                  entered.countDown();
                  try {
                    release.await();
                  } catch (InterruptedException _) {
                    interrupted.countDown();
                  }
                })
            .readingRecordsOf(EXTENSION_ID);
    var plan = plan(action);
    var connector = openSession(plan, withRecords(ALPHA));
    connector.start();
    assertThat(entered.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
    connector.followRecords(List.of(BRAVO));

    connector.stop();

    assertThat(interrupted.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
  }

  @Test
  void aRunSupersededBeforeItStartsNeverActsAndTheLatestRunActsAlone() throws Exception {
    var entered = new CountDownLatch(1);
    var running = new AtomicInteger();
    var overlapped = new AtomicInteger();
    var action =
        new StubOnConnectAction(
                SCHEMA,
                "follow",
                context -> {
                  if (running.incrementAndGet() > 1) {
                    overlapped.incrementAndGet();
                  }
                  try {
                    if (followed(context).equals(List.of("alpha"))) {
                      entered.countDown();
                      release.await();
                    }
                    recordRun(context);
                  } finally {
                    running.decrementAndGet();
                  }
                })
            .readingRecordsOf(EXTENSION_ID);
    var heldRuns = new HeldRunsExecutor(executor);
    var connector = openSession(plan(action), withRecords(ALPHA), heldRuns);
    connector.start();
    assertThat(entered.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    heldRuns.hold();
    connector.followRecords(List.of(BRAVO));
    connector.followRecords(List.of(ALPHA, BRAVO));
    heldRuns.startHeld();

    assertThat(followed(nextRun())).containsExactly("alpha", "bravo");
    assertThat(runs.poll(200, TimeUnit.MILLISECONDS)).isNull();
    assertThat(overlapped).hasValue(0);
  }

  @Test
  void closingTheConnectionReachesTheActionBehindARunSupersededBeforeItStarted() throws Exception {
    var entered = new CountDownLatch(1);
    var interrupted = new CountDownLatch(1);
    var action =
        new StubOnConnectAction(
                SCHEMA,
                "follow",
                context -> {
                  if (!followed(context).equals(List.of("alpha"))) {
                    return;
                  }
                  entered.countDown();
                  try {
                    release.await();
                  } catch (InterruptedException _) {
                    interrupted.countDown();
                  }
                })
            .readingRecordsOf(EXTENSION_ID);
    var heldRuns = new HeldRunsExecutor(executor);
    var connector = openSession(plan(action), withRecords(ALPHA), heldRuns);
    connector.start();
    assertThat(entered.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
    heldRuns.hold();
    connector.followRecords(List.of(BRAVO));
    connector.followRecords(List.of(ALPHA, BRAVO));
    heldRuns.startHeld();

    connector.stop();

    assertThat(interrupted.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
  }

  /**
   * Holds back the runs a lane starts while holding, so a test can supersede a run before it
   * begins. The attempts a run submits for its actions are never held.
   */
  private static final class HeldRunsExecutor extends AbstractExecutorService {

    private final ExecutorService delegate;
    private final List<Runnable> held = new CopyOnWriteArrayList<>();
    private volatile boolean holding;

    private HeldRunsExecutor(ExecutorService delegate) {
      this.delegate = delegate;
    }

    void hold() {
      holding = true;
    }

    void startHeld() {
      holding = false;
      held.forEach(delegate::execute);
      held.clear();
    }

    @Override
    public void execute(Runnable command) {
      if (holding && !(command instanceof RunnableFuture<?>)) {
        held.add(command);
      } else {
        delegate.execute(command);
      }
    }

    @Override
    public void shutdown() {
      delegate.shutdown();
    }

    @Override
    public List<Runnable> shutdownNow() {
      return delegate.shutdownNow();
    }

    @Override
    public boolean isShutdown() {
      return delegate.isShutdown();
    }

    @Override
    public boolean isTerminated() {
      return delegate.isTerminated();
    }

    @Override
    public boolean awaitTermination(long timeout, TimeUnit unit) throws InterruptedException {
      return delegate.awaitTermination(timeout, unit);
    }
  }

  /** Records its context, and the keys it follows as it read them while it ran. */
  private StubOnConnectAction recordingAction(String name) {
    return new StubOnConnectAction(SCHEMA, name, this::recordRun).readingRecordsOf(EXTENSION_ID);
  }

  /** Keeps the run's context, and the keys it follows as it reads them now, while it runs. */
  private void recordRun(OnConnectActionContext<NoConnectionSettings> context) {
    recordRun(context, keys(context));
  }

  /** Keeps the run's context, and the keys it followed as it read them while it ran. */
  private void recordRun(OnConnectActionContext<NoConnectionSettings> context, List<String> keys) {
    followedWhenRun.put(context, keys);
    runs.add(context);
  }

  /**
   * Records its context and holds its attempt open until the test ends, so the context stays lent.
   */
  private StubOnConnectAction recordingActionHeldOpen(String name) {
    return new StubOnConnectAction(
            SCHEMA,
            name,
            context -> {
              runs.add(context);
              release.await();
            })
        .readingRecordsOf(EXTENSION_ID);
  }

  /**
   * Records its context, then ignores every interruption until let go, and only then publishes,
   * keeping what refused it. Only its first run waits: a later one publishes at once.
   */
  private StubOnConnectAction publishingOnceLetGo(
      CountDownLatch goOn, BlockingQueue<IllegalStateException> refused) {
    return new StubOnConnectAction(
            SCHEMA,
            "stubborn",
            context -> {
              recordRun(context);
              if (goOn.getCount() == 0) {
                return;
              }
              awaitIgnoringInterruption(goOn);
              try {
                context.ingress().publish(new byte[] {1});
              } catch (IllegalStateException revoked) {
                refused.add(revoked);
              }
            })
        .readingRecordsOf(EXTENSION_ID);
  }

  private static void awaitIgnoringInterruption(CountDownLatch latch) {
    while (true) {
      try {
        latch.await();
        return;
      } catch (InterruptedException _) {
        // This action is the one that ignores its interruption.
      }
    }
  }

  /**
   * Waits until the context refuses what reaches the host, which revoking it does, then lets the
   * action go on. It is let go even when the wait fails, or it would never end and the executor
   * would never close.
   */
  private static void letGoOnceRevoked(OnConnectActionContext<?> context, CountDownLatch goOn)
      throws InterruptedException {
    try {
      var deadline = System.nanoTime() + AWAIT.toNanos();
      while (System.nanoTime() < deadline) {
        try {
          context.secretEntry(EXTENSION_ID).read();
        } catch (IllegalStateException _) {
          return;
        }
        Thread.sleep(10);
      }
      throw new AssertionError("The action's context was never revoked");
    } finally {
      goOn.countDown();
    }
  }

  private static ConnectionBehaviorPlan plan(StubOnConnectAction action) {
    return ConnectionBehaviorRegistryFixture.registryFor(SCHEMA, action)
        .planFor(SCHEMA, NoConnectionSettings.INSTANCE);
  }

  private static ConnectorCreationContext withRecords(ExtensionRecord... records) {
    var context = context(SOURCE_ID);
    return new ConnectorCreationContext(
        context.sourceId(),
        context.spec(),
        context.integration(),
        context.overrides(),
        List.of(records));
  }

  private static ExtensionRecord kept(String extensionId, String key) {
    return new ExtensionRecord(
        extensionId,
        new ConnectionRecord(COLLECTION, key, Map.of("label", key), 1, AT, null, AT, null));
  }

  /**
   * The keys the run follows: as it read them while it ran, its context being revoked once it
   * ended, or now for a run still in progress.
   */
  private List<String> followed(OnConnectActionContext<?> run) {
    var read = followedWhenRun.get(run);
    return read != null ? read : keys(run);
  }

  /** The keys of the records the run was given, in the order it was given them. */
  private static List<String> keys(OnConnectActionContext<?> run) {
    return run.records(EXTENSION_ID).list(COLLECTION).stream().map(ConnectionRecord::key).toList();
  }

  private ConnectionSession openSession(
      ConnectionBehaviorPlan plan, ConnectorCreationContext context) {
    return openSession(plan, context, executor);
  }

  private ConnectionSession openSession(
      ConnectionBehaviorPlan plan, ConnectorCreationContext context, ExecutorService executor) {
    return new ConnectionBehaviorRuntime(
            scheduler,
            executor,
            noActionSupport(),
            recorded(),
            ConnectionTaskTestSupport.noTasks(),
            Clock.systemUTC())
        .openSession(
            raw,
            context,
            OnConnectActionTestSupport.keptPlan(),
            plan,
            NoConnectionSettings.INSTANCE);
  }

  /**
   * Reads the recorded secrets, records what the actions publish and report, and lends the test's
   * files, records and task dispatch.
   */
  private ConnectionResourceSupport recorded() {
    return new ConnectionResourceSupport(
        secrets::get,
        (sourceId, payload) -> published.add(new Published(sourceId, payload)),
        hostRecords,
        imports,
        connectionFileStores,
        mock(ConnectionMediaStores.class),
        extensionRecords,
        taskDispatch,
        new ChannelWrites(
            mock(ConnectionWrites.class), ConnectionResourceTestSupport.SEND_TIMEOUT));
  }

  private ConnectionBehaviorRuntime runtime(
      OnConnectActionSupport support, ConnectionResourceSupport resources) {
    return new ConnectionBehaviorRuntime(
        scheduler,
        executor,
        support,
        resources,
        ConnectionTaskTestSupport.noTasks(),
        Clock.systemUTC());
  }

  private OnConnectActionContext<NoConnectionSettings> nextRun() throws InterruptedException {
    var run = runs.poll(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
    assertThat(run).as("an action run").isNotNull();
    return run;
  }

  private static void awaitSize(List<?> values, int size) throws InterruptedException {
    var deadline = System.nanoTime() + AWAIT.toNanos();
    while (values.size() < size && System.nanoTime() < deadline) {
      Thread.sleep(10);
    }
  }
}
