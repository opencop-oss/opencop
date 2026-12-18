// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.task;

import static com.opencop.api.connect.technical.gateway.resource.ConnectionResourceTestSupport.resources;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.api.connect.business.model.task.ClaimedConnectionTask;
import com.opencop.api.connect.business.model.task.TaskAttemptOutcome;
import com.opencop.api.connect.ports.gateway.dataimport.ImportPublisher;
import com.opencop.api.connect.ports.gateway.hostrecord.HostRecordPublisher;
import com.opencop.api.connect.ports.usecase.connection.ConnectionWrites;
import com.opencop.api.connect.technical.gateway.capability.CapabilityTestSupport;
import com.opencop.api.connect.technical.gateway.resource.ConnectionResourceSupport;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan.TaskHandlerStep;
import com.opencop.core.sdk.business.model.integration.connection.settings.NoConnectionSettings;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.connection.spec.security.NoSecurity;
import com.opencop.core.sdk.model.connection.spec.transport.TcpConfig;
import com.opencop.core.sdk.model.dataimport.FileImport;
import com.opencop.core.sdk.model.dataimport.ImportInstruction;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.ports.gateway.secrets.SecretReader;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskContext;
import com.opencop.core.sdk.ports.integration.connection.dataimport.ConnectionImports;
import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;
import com.opencop.core.sdk.technical.gateway.db.task.ConnectionTaskPayloads;
import com.opencop.core.sdk.technical.gateway.db.task.UnreadableTaskPayloadException;
import com.opencop.core.sdk.testing.integration.connection.behavior.TestConnectionSchema;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler;
import java.io.ByteArrayInputStream;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.ObjectMapper;

class ConnectionTaskAttemptsTest {

  private static final Duration AWAIT = Duration.ofSeconds(5);
  private static final String KIND = "fetch-file";
  private static final TestConnectionSchema SCHEMA =
      new TestConnectionSchema(UUID.randomUUID(), 1, "Test", "A test integration");
  private static final ConnectionSpec SETUP =
      new ConnectionSpec(
          new TcpConfig("127.0.0.1", 8087, 3000, 1000, true, null, new NoSecurity()));
  private static final ClaimedConnectionTask TASK = claimed("{\"n\": 1, \"addedLater\": true}");

  private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();
  private final List<UUID> publishedFor = new CopyOnWriteArrayList<>();
  private final List<byte[]> sent = new CopyOnWriteArrayList<>();
  private final ImportPublisher imports = mock(ImportPublisher.class);
  private final HostRecordPublisher hostRecords = mock(HostRecordPublisher.class);
  private final ConnectionResourceSupport resources =
      resources(
          mock(SecretReader.class),
          (sourceId, _) -> publishedFor.add(sourceId),
          hostRecords,
          imports,
          new ConnectionWrites() {
            @Override
            public void send(UUID sourceId, byte[] payload) {
              sent.add(payload);
            }

            @Override
            public void restart(UUID sourceId, Throwable reason) {
              // The test's connection never stalls.
            }
          });
  private final ConnectionTaskAttempts attempts =
      new ConnectionTaskAttempts(
          new ConnectionTaskPayloads(new ObjectMapper()), CapabilityTestSupport.invocation());

  @AfterEach
  void stopTheExecutor() {
    executor.shutdownNow();
  }

  /** A field the record does not declare is ignored, and one the payload lacks is null. */
  @Test
  void aCallThatReturnsSucceedsWithTheTasksPayloadReadAsItsKindsRecord() {
    var payloads = new CopyOnWriteArrayList<StubTaskHandler.Payload>();

    var outcome = calls(handler((_, payload) -> payloads.add(payload))).attempt(AWAIT);

    assertThat(outcome).isEqualTo(TaskAttemptOutcome.SUCCEEDED);
    assertThat(payloads).containsExactly(new StubTaskHandler.Payload(null, 1));
  }

  @Test
  void aPayloadThatCannotBeReadAsItsKindsRecordCallsNothing() {
    var called = new AtomicBoolean();
    var handler = handler((_, _) -> called.set(true));

    assertThatThrownBy(() -> calls(handler, claimed("{\"n\": \"many\"}")))
        .isInstanceOf(UnreadableTaskPayloadException.class)
        .hasMessageContaining("Payload");
    assertThat(called).isFalse();
  }

  @Test
  void aCallThatThrowsFails() {
    var outcome =
        calls(
                handler(
                    (_, _) -> {
                      throw new IllegalStateException("upstream refused");
                    }))
            .attempt(AWAIT);

    assertThat(outcome).isEqualTo(TaskAttemptOutcome.FAILED);
  }

  @Test
  void aCallThatOutlivesItsTimeLimitIsInterruptedAndFails() throws Exception {
    var interrupted = new CountDownLatch(1);

    var outcome =
        calls(blocking(new CountDownLatch(1), interrupted)).attempt(Duration.ofMillis(100));

    assertThat(outcome).isEqualTo(TaskAttemptOutcome.FAILED);
    assertThat(interrupted.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
  }

  @Test
  void abandoningInterruptsTheCallInProgressAndHandsTheTaskBack() throws Exception {
    var running = new CountDownLatch(1);
    var interrupted = new CountDownLatch(1);
    var calls = calls(blocking(running, interrupted));
    var outcome = CompletableFuture.supplyAsync(() -> calls.attempt(AWAIT), executor);
    assertThat(running.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    calls.abandon();

    assertThat(outcome.get(AWAIT.toMillis(), TimeUnit.MILLISECONDS))
        .isEqualTo(TaskAttemptOutcome.ABANDONED);
    assertThat(interrupted.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
  }

  /** As when the connection stops for good between a last attempt and its give-up. */
  @Test
  void aCallAbandonedBeforeItBeginsNeverRunsItsHandler() {
    var called = new AtomicBoolean();
    var calls = calls(handler((_, _) -> called.set(true)).givingUpWith((_, _) -> called.set(true)));

    calls.abandon();

    assertThat(calls.attempt(AWAIT)).isEqualTo(TaskAttemptOutcome.ABANDONED);
    assertThat(calls.giveUp(AWAIT)).isEqualTo(TaskAttemptOutcome.ABANDONED);
    assertThat(called).isFalse();
  }

  @Test
  void anAbandonedCallIsWaitedForUntilItsHandlerStops() throws Exception {
    var running = new CountDownLatch(1);
    var stopped = new AtomicBoolean();
    var calls =
        calls(
            handler(
                (_, _) -> {
                  running.countDown();
                  try {
                    Thread.sleep(AWAIT.multipliedBy(4));
                  } catch (InterruptedException e) {
                    // A handler tidying up before it stops, as the host lets it.
                    Thread.sleep(200);
                    stopped.set(true);
                    throw e;
                  }
                }));
    var outcome = CompletableFuture.supplyAsync(() -> calls.attempt(AWAIT), executor);
    assertThat(running.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    calls.abandon();

    assertThat(outcome.get(AWAIT.toMillis(), TimeUnit.MILLISECONDS))
        .isEqualTo(TaskAttemptOutcome.ABANDONED);
    assertThat(stopped).isTrue();
  }

  /** Interrupted at its time limit, a handler tidying up can no longer act for the connection. */
  @Test
  void aCallPastItsTimeLimitCanNoLongerActThroughTheHostWhileItStops() {
    var refusedWhileStopping = new AtomicReference<Throwable>();
    var calls =
        calls(
            handler(
                (context, _) -> {
                  try {
                    Thread.sleep(AWAIT.multipliedBy(4));
                  } catch (InterruptedException e) {
                    try {
                      context.ingress().publish(new byte[] {9});
                    } catch (IllegalStateException refused) {
                      refusedWhileStopping.set(refused);
                    }
                    throw e;
                  }
                }));

    var outcome = calls.attempt(Duration.ofMillis(100));

    assertThat(outcome).isEqualTo(TaskAttemptOutcome.FAILED);
    assertThat(refusedWhileStopping.get()).isInstanceOf(IllegalStateException.class);
    assertThat(publishedFor).isEmpty();
  }

  /** Task failures log as on-connect actions' do: a repeated failure without its stack trace. */
  @Test
  void aTaskFailingTheSameWayAgainLogsItsStackTraceOnce() {
    var logger = (Logger) LoggerFactory.getLogger(ConnectionTaskAttempts.class);
    var appender = new ListAppender<ILoggingEvent>();
    appender.start();
    logger.addAppender(appender);
    var failing =
        handler(
            (_, _) -> {
              throw new IllegalStateException("upstream refused");
            });
    try {
      calls(failing).attempt(AWAIT);
      calls(failing).attempt(AWAIT);
    } finally {
      logger.detachAppender(appender);
    }

    assertThat(appender.list)
        .extracting(event -> event.getThrowableProxy() != null)
        .containsExactly(true, false);
    assertThat(appender.list.get(1).getFormattedMessage()).contains("failed again");
  }

  /**
   * A task succeeding after another of its kind failed logs nothing here, as the task runner logs
   * each success; the next failure of the kind is a new one, with its stack trace.
   */
  @Test
  void aSuccessClearsItsKindsFailureWithoutLoggingIt() {
    var logger = (Logger) LoggerFactory.getLogger(ConnectionTaskAttempts.class);
    var appender = new ListAppender<ILoggingEvent>();
    appender.start();
    logger.addAppender(appender);
    var failing =
        handler(
            (_, _) -> {
              throw new IllegalStateException("upstream refused");
            });
    try {
      calls(failing).attempt(AWAIT);
      calls(handler((_, _) -> {})).attempt(AWAIT);
      calls(failing).attempt(AWAIT);
    } finally {
      logger.detachAppender(appender);
    }

    assertThat(appender.list)
        .extracting(event -> event.getThrowableProxy() != null)
        .containsExactly(true, true);
    assertThat(appender.list).noneMatch(event -> event.getFormattedMessage().contains("again"));
  }

  @Test
  void giveUpCallsTheHandlersGiveUp() {
    var givenUp = new CopyOnWriteArrayList<Integer>();
    var handler =
        handler((_, _) -> {}).givingUpWith((context, _) -> givenUp.add(context.attempt()));

    var outcome = calls(handler).giveUp(AWAIT);

    assertThat(outcome).isEqualTo(TaskAttemptOutcome.SUCCEEDED);
    assertThat(givenUp).containsExactly(1);
  }

  @Test
  void aGiveUpIsToldWhatTheLastAttemptThrew() {
    var refused = new IllegalStateException("upstream refused");
    var toldOf = new AtomicReference<Throwable>();
    var calls =
        calls(
            handler(
                    (_, _) -> {
                      throw refused;
                    })
                .givingUpWith((_, _, lastFailure) -> toldOf.set(lastFailure)));

    calls.attempt(AWAIT);
    calls.giveUp(AWAIT);

    assertThat(toldOf.get()).isSameAs(refused);
  }

  @Test
  void aGiveUpIsToldTheLastAttemptOutlivedItsTimeLimit() {
    var toldOf = new AtomicReference<Throwable>();
    var calls =
        calls(
            blocking(new CountDownLatch(1), new CountDownLatch(1))
                .givingUpWith((_, _, lastFailure) -> toldOf.set(lastFailure)));

    calls.attempt(Duration.ofMillis(100));
    calls.giveUp(AWAIT);

    assertThat(toldOf.get()).isInstanceOf(TimeoutException.class).hasMessageContaining("PT0.1S");
  }

  @Test
  void aCallPublishesAsItsConnectionAndNothingOnceItEnded() {
    var lent = new AtomicReference<ConnectionTaskContext<NoConnectionSettings>>();
    var keptFiles = new AtomicReference<WritableConnectionFiles>();
    var keptSecrets = new AtomicReference<SecretReader>();
    var keptImports = new AtomicReference<ConnectionImports>();

    calls(
            handler(
                (context, _) -> {
                  lent.set(context);
                  keptFiles.set(context.files());
                  keptSecrets.set(context.setupSecrets());
                  keptImports.set(context.imports());
                  context.ingress().publish(new byte[] {1});
                }))
        .attempt(AWAIT);

    assertThat(publishedFor).containsExactly(TASK.sourceId());
    var ingress = lent.get().ingress();
    assertThatIllegalStateException().isThrownBy(() -> ingress.publish(new byte[] {2}));
    var records = lent.get().records("fixture-sync");
    assertThatIllegalStateException().isThrownBy(() -> records.list("files"));
    assertThatIllegalStateException()
        .isThrownBy(() -> keptFiles.get().put(new ByteArrayInputStream(new byte[] {3})));
    assertThatIllegalStateException()
        .isThrownBy(() -> keptFiles.get().link(UUID.randomUUID(), "copy.zip"));
    assertThatIllegalStateException().isThrownBy(() -> keptSecrets.get().read("any"));
    assertThatIllegalStateException()
        .isThrownBy(
            () -> keptImports.get().publish(UUID.randomUUID(), List.of(new byte[] {4}), List.of()));
    assertThat(publishedFor).hasSize(1);
  }

  @Test
  void aCallSendsOnItsConnectionsSocketAndNothingOnceItEnded() {
    var lent = new AtomicReference<ConnectionTaskContext<NoConnectionSettings>>();

    calls(
            handler(
                (context, _) -> {
                  lent.set(context);
                  context.channel().send(new byte[] {4, 2});
                }))
        .attempt(AWAIT);

    assertThat(sent).singleElement().isEqualTo(new byte[] {4, 2});
    var channel = lent.get().channel();
    assertThatIllegalStateException().isThrownBy(() -> channel.send(new byte[] {1}));
    assertThat(sent).hasSize(1);
  }

  /** The Processor records them for the connection, while it is bound to the integration. */
  @Test
  void aCallReportsGroupChangesAsItsConnectionsIntegrationsAndNothingOnceItEnded() {
    var lent = new AtomicReference<ConnectionTaskContext<NoConnectionSettings>>();
    var changes = List.of(GroupChange.retire("beans"));

    calls(
            handler(
                (context, _) -> {
                  lent.set(context);
                  context.groupChanges().report(changes);
                }))
        .attempt(AWAIT);

    verify(hostRecords).reportGroupChanges(TASK.sourceId(), SCHEMA.integrationId(), changes);
    var groupChanges = lent.get().groupChanges();
    assertThatIllegalStateException().isThrownBy(() -> groupChanges.report(changes));
    verifyNoMoreInteractions(hostRecords);
  }

  /**
   * A task's import goes out before what it then says about the import, as the processor applies
   * them in their order on the raw topic: a join sent after its import joins the import's objects.
   */
  @Test
  void aCallsImportGoesOutBeforeWhatItThenSaysAboutIt() {
    var importId = UUID.randomUUID();

    calls(
            handler(
                (context, _) -> {
                  context.imports().publish(importId, List.of(new byte[] {1}), List.of());
                  context.importGroupChanges().join(importId, "beans");
                }))
        .attempt(AWAIT);

    var order = inOrder(imports, hostRecords);
    order
        .verify(imports)
        .publish(eq(TASK.sourceId()), eq(SCHEMA.integrationId()), eq(importId), any(), any());
    order.verify(hostRecords).instruct(eq(TASK.sourceId()), any());
  }

  /** Named with the connection's integration, so only its own files can be imported. */
  @Test
  void aCallImportsItsIntegrationsFilesOnItsConnectionAndNothingOnceItEnded() {
    var lent = new AtomicReference<ConnectionTaskContext<NoConnectionSettings>>();
    var importId = UUID.randomUUID();
    var file = new FileImport(UUID.randomUUID(), UUID.randomUUID());

    calls(
            handler(
                (context, _) -> {
                  lent.set(context);
                  context.imports().publish(importId, List.of(), List.of(file));
                }))
        .attempt(AWAIT);

    verify(imports)
        .publish(TASK.sourceId(), SCHEMA.integrationId(), importId, List.of(), List.of(file));
    var connectionImports = lent.get().imports();
    assertThatIllegalStateException()
        .isThrownBy(() -> connectionImports.publish(importId, List.of(), List.of(file)));
    verifyNoMoreInteractions(imports);
  }

  /** As Group Changes are, so the Processor records them only while it is bound to it. */
  @Test
  void aCallChangesGroupsByImportAsItsConnectionsIntegrationAndNothingOnceItEnded() {
    var lent = new AtomicReference<ConnectionTaskContext<NoConnectionSettings>>();
    var importId = UUID.randomUUID();

    calls(
            handler(
                (context, _) -> {
                  lent.set(context);
                  context.importGroupChanges().join(importId, "beans");
                  context.importGroupChanges().leave(importId, "rice");
                }))
        .attempt(AWAIT);

    var order = inOrder(hostRecords);
    order
        .verify(hostRecords)
        .instruct(
            TASK.sourceId(), ImportInstruction.join(importId, "beans", SCHEMA.integrationId()));
    order
        .verify(hostRecords)
        .instruct(
            TASK.sourceId(), ImportInstruction.leave(importId, "rice", SCHEMA.integrationId()));
    var importGroupChanges = lent.get().importGroupChanges();
    assertThatIllegalStateException().isThrownBy(() -> importGroupChanges.join(importId, "beans"));
    verifyNoMoreInteractions(hostRecords, imports);
  }

  private ConnectionTaskAttempts.Calls<?, ?> calls(StubTaskHandler handler) {
    return calls(handler, TASK);
  }

  private ConnectionTaskAttempts.Calls<?, ?> calls(
      StubTaskHandler handler, ClaimedConnectionTask task) {
    return attempts.forTask(
        task,
        new TaskHandlerStep(handler.name(), handler, NoConnectionSettings.INSTANCE),
        new ConnectionTaskLanes.Binding(
            resources.forConnection(task.sourceId(), SCHEMA.reference(), SETUP), Map.of()));
  }

  private static ClaimedConnectionTask claimed(String encodedPayload) {
    return new ClaimedConnectionTask(UUID.randomUUID(), UUID.randomUUID(), KIND, encodedPayload, 1);
  }

  private static StubTaskHandler handler(StubTaskHandler.Run run) {
    return new StubTaskHandler(SCHEMA, KIND, run);
  }

  /** Runs until released or interrupted, counting the interruption. */
  private static StubTaskHandler blocking(CountDownLatch running, CountDownLatch interrupted) {
    return handler(
        (_, _) -> {
          running.countDown();
          try {
            Thread.sleep(AWAIT.multipliedBy(4));
          } catch (InterruptedException e) {
            interrupted.countDown();
            throw e;
          }
        });
  }
}
