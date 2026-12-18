// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.component.task;

import static com.opencop.api.connect.technical.gateway.socket.OnConnectActionTestSupport.noActionSupport;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.opencop.api.connect.business.connector.ConnectionLifecycleService;
import com.opencop.api.connect.business.connector.ConnectionManager;
import com.opencop.api.connect.business.connector.DefaultConnectorListener;
import com.opencop.api.connect.business.reconciliation.DesiredOwnershipReconciler;
import com.opencop.api.connect.business.reconciliation.DesiredStateOutagePolicy;
import com.opencop.api.connect.business.support.fake.NoopAccessModeTransitionRecorder;
import com.opencop.api.connect.business.support.fake.NoopIntegrationAvailabilityRecorder;
import com.opencop.api.connect.business.usecase.event.RawBytesEventHandler;
import com.opencop.api.connect.business.usecase.file.ConnectionFileStoresUsecase;
import com.opencop.api.connect.business.usecase.record.ExtensionRecordsUsecase;
import com.opencop.api.connect.business.usecase.task.RunConnectionTasksUsecase;
import com.opencop.api.connect.business.usecase.task.TaskDispatchUsecase;
import com.opencop.api.connect.component.support.AbstractSocketComponentIT;
import com.opencop.api.connect.component.support.ConnectComponentDatabaseSupport;
import com.opencop.api.connect.component.support.fixture.RecordingBrokerProducer;
import com.opencop.api.connect.component.support.fixture.TcpTestServer;
import com.opencop.api.connect.ports.gateway.hostrecord.HostRecordPublisher;
import com.opencop.api.connect.ports.usecase.connection.ConnectionWrites;
import com.opencop.api.connect.ports.usecase.media.ConnectionMediaStores;
import com.opencop.api.connect.technical.config.ConnectProperties;
import com.opencop.api.connect.technical.gateway.capability.CapabilityTestSupport;
import com.opencop.api.connect.technical.gateway.kafka.KafkaImportPublisher;
import com.opencop.api.connect.technical.gateway.postgres.JdbcConnectionTaskQueue;
import com.opencop.api.connect.technical.gateway.resolver.TcpFramingResolver;
import com.opencop.api.connect.technical.gateway.resource.ChannelWrites;
import com.opencop.api.connect.technical.gateway.resource.ConnectionResourceSupport;
import com.opencop.api.connect.technical.gateway.socket.ConnectionBehaviorRuntime;
import com.opencop.api.connect.technical.gateway.socket.ConnectorRegistry;
import com.opencop.api.connect.technical.gateway.socket.factory.ConnectorFactory;
import com.opencop.api.connect.technical.gateway.socket.factory.tcp.TcpFactoryTestAccess;
import com.opencop.api.connect.technical.gateway.socket.factory.udp.UdpConnectorFactory;
import com.opencop.api.connect.technical.gateway.task.ConnectionTaskAttempts;
import com.opencop.api.connect.technical.gateway.task.ConnectionTaskLanes;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExpectedRevision;
import com.opencop.core.sdk.business.model.integration.connection.extension.RecordLimits;
import com.opencop.core.sdk.business.registry.integration.connection.behavior.ConnectionBehaviorRegistry;
import com.opencop.core.sdk.business.registry.integration.connection.mapping.ConnectionMappingRegistry;
import com.opencop.core.sdk.business.registry.integration.connection.settings.ConnectionSettingsRegistry;
import com.opencop.core.sdk.business.usecase.integration.connection.extension.ConnectionRecordStores;
import com.opencop.core.sdk.business.usecase.integration.connection.task.ConnectionTaskDispatcher;
import com.opencop.core.sdk.integration.builtin.business.model.NativeConnectionMappingContribution;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.datasource.AccessMode;
import com.opencop.core.sdk.model.nudge.SocketReconciliationNudge;
import com.opencop.core.sdk.ports.gateway.blob.BlobClient;
import com.opencop.core.sdk.ports.gateway.connection.NudgePublisher;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.ports.gateway.secrets.ConnectionStore;
import com.opencop.core.sdk.ports.gateway.secrets.SecretReader;
import com.opencop.core.sdk.ports.gateway.socket.ConnectorState;
import com.opencop.core.sdk.ports.integration.connection.ConnectionRefusedException;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionException;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionRecords;
import com.opencop.core.sdk.technical.gateway.blob.BlobConnectionFileStorage;
import com.opencop.core.sdk.technical.gateway.db.connection.JdbcConnectionWriteGuard;
import com.opencop.core.sdk.technical.gateway.db.connection.TransactionalGuardedConnectionWrites;
import com.opencop.core.sdk.technical.gateway.db.record.JdbcConnectionRecordGateway;
import com.opencop.core.sdk.technical.gateway.db.task.ConnectionTaskPayloads;
import com.opencop.core.sdk.technical.gateway.db.task.JdbcConnectionTaskStore;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.function.Predicate;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/**
 * Connection tasks as the Connect instance running a connection claims and runs them, against the
 * real task table and a real TCP peer.
 */
class ConnectionTaskComponentIT extends AbstractSocketComponentIT {

  private static final String INSTANCE = "connect-component-tasks";
  private static final String OTHER_INSTANCE = "connect-component-tasks-other";
  private static final byte[] UPSTREAM = "to-the-upstream".getBytes(StandardCharsets.UTF_8);
  private static final String KIND = "fetch-file";
  private static final String OTHER_KIND = "announce";
  private static final Duration AWAIT = Duration.ofSeconds(5);
  private static final Duration QUIET = Duration.ofMillis(300);
  private static final String PENDING = "PENDING";

  /** A payload no socket's buffers hold, so its write blocks until the upstream reads. */
  private static final byte[] MORE_THAN_SOCKET_BUFFERS = new byte[32 * 1024 * 1024];

  private static final ConnectProperties.Tasks TASKS = new ConnectProperties().getTasks();
  private static final RecordLimits RECORD_LIMITS = new RecordLimits(1_024, 2);
  private static final String EXTENSION = ConnectComponentDatabaseSupport.ACTION_RECORDS_EXTENSION;
  private static final ScheduledThreadPoolExecutor TIMER =
      new ScheduledThreadPoolExecutor(
          1, Thread.ofPlatform().daemon().name("task-component-timer-", 0).factory());
  private static final ExecutorService BEHAVIOR_EXECUTOR =
      Executors.newVirtualThreadPerTaskExecutor();

  private final ObjectMapper objectMapper = new ObjectMapper();
  private final Map<String, byte[]> blobs = new ConcurrentHashMap<>();
  private final RecordingBrokerProducer broker = new RecordingBrokerProducer();
  private final NudgePublisher nudges = mock(NudgePublisher.class);
  private final HostRecordPublisher hostRecords = mock(HostRecordPublisher.class);

  /** How long a task's write may run before its connection restarts; a test may shorten it. */
  private Duration sendTimeout = Duration.ofSeconds(10);

  private final List<ConnectionTaskLanes> openedLanes = new CopyOnWriteArrayList<>();

  @AfterEach
  void stopTheLanes() {
    openedLanes.forEach(ConnectionTaskLanes::close);
  }

  // Claiming

  @Test
  void aWakeUpRunsATaskOnItsConnectedConnection() throws Exception {
    var ran = new CountDownLatch(1);
    var payloads = new CopyOnWriteArrayList<StubTaskHandler.Payload>();
    var host =
        host(
            new StubTaskHandler(
                NATIVE_SCHEMA,
                KIND,
                (_, payload) -> {
                  payloads.add(payload);
                  ran.countDown();
                }));
    var sourceId = host.connect();

    dispatch(sourceId, KIND, "file-1", "{\"name\": \"alpha.zip\"}");
    host.lanes().wake(sourceId);

    assertThat(ran.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
    assertThat(payloads).containsExactly(new StubTaskHandler.Payload("alpha.zip", null));
    awaitNoTask(sourceId);
  }

  @Test
  void aTaskDispatchedWhileTheConnectionWasDownRunsWhenItConnects() throws Exception {
    var ran = new CountDownLatch(1);
    var host = host(new StubTaskHandler(NATIVE_SCHEMA, KIND, (_, _) -> ran.countDown()));
    var sourceId = UUID.randomUUID();
    host.seed(sourceId);
    dispatch(sourceId, KIND, "file-1", "{}");

    host.reconciler().reconcileOnce();

    assertThat(ran.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
    awaitNoTask(sourceId);
  }

  @Test
  void aMissedWakeUpStillRunsWithinOneSweep() throws Exception {
    var ran = new CountDownLatch(1);
    var host = host(new StubTaskHandler(NATIVE_SCHEMA, KIND, (_, _) -> ran.countDown()));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");
    assertThat(ran.await(QUIET.toMillis(), TimeUnit.MILLISECONDS)).isFalse();

    host.lanes().sweep();

    assertThat(ran.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
    awaitNoTask(sourceId);
  }

  @Test
  void aTaskWhoseClaimRanOutUnderAnotherInstanceIsClaimedAndRun() throws Exception {
    var attempts = new CopyOnWriteArrayList<Integer>();
    var host =
        host(
            new StubTaskHandler(
                NATIVE_SCHEMA, KIND, (context, _) -> attempts.add(context.attempt())));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");
    jdbc(
        """
        UPDATE profiles.connection_task
           SET state = 'RUNNING', attempts = 1, claimed_by = :other,
               claimed_until = now() - interval '1 second'
         WHERE source_id = :sourceId
        """,
        Map.of("other", OTHER_INSTANCE, "sourceId", sourceId));

    host.lanes().sweep();

    awaitNoTask(sourceId);
    assertThat(attempts).containsExactly(2);
  }

  /**
   * A run of this instance killed mid-task leaves its claim under the instance's name, its end far
   * off: the next run hands it back at once, and it runs again with its attempt counted.
   */
  @Test
  void aTaskAnEarlierRunOfThisInstanceLeftClaimedIsHandedBackAndRunsAgain() throws Exception {
    var attempts = new CopyOnWriteArrayList<Integer>();
    var host =
        host(
            new StubTaskHandler(
                NATIVE_SCHEMA, KIND, (context, _) -> attempts.add(context.attempt())));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");
    claimUntilFarOff(sourceId, INSTANCE);

    host.lanes().handBackEarlierClaims();

    var handedBack = awaitTask(sourceId, task -> PENDING.equals(task.state()));
    assertThat(handedBack.attempts()).isEqualTo(1);
    assertThat(handedBack.claimedBy()).isNull();
    assertThat(handedBack.secondsUntilDue()).isNotPositive();
    host.lanes().sweep();
    awaitNoTask(sourceId);
    assertThat(attempts).containsExactly(2);
  }

  @Test
  void anotherInstancesClaimIsNotHandedBack() throws Exception {
    var host = host(new StubTaskHandler(NATIVE_SCHEMA, KIND, (_, _) -> {}));
    var claimedElsewhere = host.connect();
    dispatch(claimedElsewhere, KIND, "file-1", "{}");
    claimUntilFarOff(claimedElsewhere, OTHER_INSTANCE);
    // A connection not running here whose task this instance's earlier run claimed: once it is
    // handed back, the hand-back has run.
    var claimedHere = UUID.randomUUID();
    ConnectComponentDatabaseSupport.seedSocketSource(
        claimedHere, "beta", host.spec(), AccessMode.READ_WRITE, true, INSTANCE, objectMapper);
    dispatch(claimedHere, KIND, "file-1", "{}");
    claimUntilFarOff(claimedHere, INSTANCE);

    host.lanes().handBackEarlierClaims();

    awaitTask(claimedHere, task -> PENDING.equals(task.state()));
    assertThat(task(claimedElsewhere))
        .hasValueSatisfying(
            stillClaimed -> {
              assertThat(stillClaimed.state()).isEqualTo("RUNNING");
              assertThat(stillClaimed.claimedBy()).isEqualTo(OTHER_INSTANCE);
            });
  }

  @Test
  void aTaskOfAKindNoEnabledHandlerRunsWaitsWithNoAttemptUsed() throws Exception {
    var host = host(new StubTaskHandler(NATIVE_SCHEMA, KIND, (_, _) -> {}));
    var sourceId = host.connect();

    dispatch(sourceId, "unknown-kind", "file-1", "{}");
    host.lanes().wake(sourceId);
    host.lanes().sweep();

    assertThat(task(sourceId))
        .isPresent()
        .hasValueSatisfying(
            waiting -> {
              assertThat(waiting.state()).isEqualTo(PENDING);
              assertThat(waiting.attempts()).isZero();
            });
  }

  /** The handler is never called with what it cannot read. */
  @Test
  void aTaskWhosePayloadCannotBeReadAsItsKindsRecordIsDeleted() throws Exception {
    var ran = new AtomicInteger();
    var host = host(new StubTaskHandler(NATIVE_SCHEMA, KIND, (_, _) -> ran.incrementAndGet()));
    var sourceId = host.connect();

    dispatch(sourceId, KIND, "file-1", "{\"n\": \"many\"}");
    host.lanes().wake(sourceId);

    awaitNoTask(sourceId);
    assertThat(ran).hasValue(0);
  }

  /**
   * A slow former holder, whose claim ran out and whose task another instance claimed, neither
   * deletes, retries nor hands back the task that instance now runs.
   */
  @Test
  void aClaimTakenOverByAnotherInstanceIsNotSettledByTheOneThatLostIt() {
    var sourceId = UUID.randomUUID();
    ConnectComponentDatabaseSupport.seedSocketSource(
        sourceId, "alpha", fixture.tcpSpec(1), true, INSTANCE, objectMapper);
    dispatch(sourceId, KIND, "file-1", "{}");
    var queue = new JdbcConnectionTaskQueue(ConnectComponentDatabaseSupport.jdbc());
    var lost =
        queue
            .claim(
                sourceId,
                NATIVE_SCHEMA.integration().id(),
                Set.of(KIND),
                INSTANCE,
                1,
                Duration.ofMinutes(1))
            .getFirst();
    claimUntilFarOff(sourceId, OTHER_INSTANCE);

    queue.delete(lost, INSTANCE);
    queue.retry(lost, INSTANCE, Duration.ofMinutes(1));
    queue.release(lost, INSTANCE);

    assertThat(task(sourceId))
        .hasValueSatisfying(
            takenOver -> {
              assertThat(takenOver.state()).isEqualTo("RUNNING");
              assertThat(takenOver.claimedBy()).isEqualTo(OTHER_INSTANCE);
              assertThat(takenOver.attempts()).isEqualTo(1);
            });
  }

  /**
   * A connection whose plan still runs with the integration it left claims none of the tasks of the
   * one it moved to, though a handler of the same kind name runs there.
   */
  @Test
  void aTaskIsClaimedOnlyForTheIntegrationThatDispatchedIt() {
    var sourceId = UUID.randomUUID();
    ConnectComponentDatabaseSupport.seedSocketSource(
        sourceId, "alpha", fixture.tcpSpec(1), true, INSTANCE, objectMapper);
    dispatch(sourceId, KIND, "file-1", "{}");
    var queue = new JdbcConnectionTaskQueue(ConnectComponentDatabaseSupport.jdbc());
    var claimFor = Duration.ofMinutes(1);

    assertThat(queue.claim(sourceId, UUID.randomUUID(), Set.of(KIND), INSTANCE, 1, claimFor))
        .isEmpty();
    assertThat(
            queue.claim(
                sourceId, NATIVE_SCHEMA.integration().id(), Set.of(KIND), INSTANCE, 1, claimFor))
        .singleElement()
        .satisfies(claimed -> assertThat(claimed.kind()).isEqualTo(KIND));
  }

  @Test
  void eachTaskRunsTheHandlerOfItsKind() throws Exception {
    var fetched = new CopyOnWriteArrayList<StubTaskHandler.Payload>();
    var announced = new CopyOnWriteArrayList<StubTaskHandler.Payload>();
    var host =
        host(
            new StubTaskHandler(NATIVE_SCHEMA, KIND, (_, payload) -> fetched.add(payload)),
            new StubTaskHandler(NATIVE_SCHEMA, OTHER_KIND, (_, payload) -> announced.add(payload)));
    var sourceId = host.connect();

    dispatch(sourceId, KIND, "file-1", "{\"name\": \"alpha.zip\"}");
    dispatch(sourceId, OTHER_KIND, "file-1", "{\"name\": \"bravo\"}");
    host.lanes().wake(sourceId);

    awaitNoTask(sourceId);
    assertThat(fetched).containsExactly(new StubTaskHandler.Payload("alpha.zip", null));
    assertThat(announced).containsExactly(new StubTaskHandler.Payload("bravo", null));
  }

  // Attempts

  @Test
  void aFailedTaskWaitsItsBackoffAndGivesUpOnceAfterItsLastAttempt() throws Exception {
    var attempts = new AtomicInteger();
    var givenUp = new CopyOnWriteArrayList<Integer>();
    var host =
        host(
            new StubTaskHandler(
                    NATIVE_SCHEMA,
                    KIND,
                    (_, _) -> {
                      attempts.incrementAndGet();
                      throw new IllegalStateException("upstream refused");
                    })
                .attemptedAtMost(2)
                .givingUpWith((context, _) -> givenUp.add(context.attempt())));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");

    host.lanes().wake(sourceId);

    // Waking claims in the background: wait for the failed first attempt, not the task as
    // dispatched.
    var waiting = awaitTask(sourceId, task -> PENDING.equals(task.state()) && task.attempts() == 1);
    assertThat(waiting.secondsUntilDue())
        .isBetween(
            TASKS.getBackoffBase().toSeconds() - 5d, TASKS.getBackoffBase().toSeconds() + 1d);
    host.lanes().sweep();
    assertThat(attempts).hasValue(1);

    makeDue(sourceId);
    host.lanes().sweep();

    awaitNoTask(sourceId);
    assertThat(attempts).hasValue(2);
    assertThat(givenUp).containsExactly(2);
  }

  @Test
  void theTimeLimitInterruptsTheHandler() throws Exception {
    var interrupted = new CountDownLatch(1);
    var host =
        host(
            new StubTaskHandler(
                    NATIVE_SCHEMA,
                    KIND,
                    (_, _) -> {
                      try {
                        Thread.sleep(AWAIT.multipliedBy(4));
                      } catch (InterruptedException e) {
                        interrupted.countDown();
                        throw e;
                      }
                    })
                .limitedTo(Duration.ofMillis(200)));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");

    host.lanes().wake(sourceId);

    assertThat(interrupted.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
    var retried = awaitTask(sourceId, task -> PENDING.equals(task.state()));
    assertThat(retried.attempts()).isEqualTo(1);
  }

  // What a running task survives

  @Test
  void aRecordChangeDoesNotInterruptARunningTask() throws Exception {
    var running = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    var interrupted = new AtomicInteger();
    var host = host(blockingHandler(running, release, interrupted));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");
    host.lanes().wake(sourceId);
    assertThat(running.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    ConnectComponentDatabaseSupport.seedExtensionRecord(
        sourceId, NATIVE_SCHEMA.integration().id(), "fixture-sync", "items", "one", "{}", 1);
    host.reconciler().reconcileOnce();
    release.countDown();

    awaitNoTask(sourceId);
    assertThat(interrupted).hasValue(0);
  }

  @Test
  void aRunningTaskFinishesWhenItsConnectionDrops() throws Exception {
    var running = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    var interrupted = new AtomicInteger();
    var host = host(blockingHandler(running, release, interrupted));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");
    host.lanes().wake(sourceId);
    assertThat(running.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    host.server().closeClientConnection();
    awaitRuntimeState(host.manager(), sourceId, ConnectorState.DISCONNECTED);
    release.countDown();

    awaitNoTask(sourceId);
    assertThat(interrupted).hasValue(0);
  }

  @Test
  void aDisconnectedConnectionsTaskWaitsWithNoAttemptUsedAndRunsOnceItReconnects()
      throws Exception {
    var ran = new CountDownLatch(1);
    var host = host(new StubTaskHandler(NATIVE_SCHEMA, KIND, (_, _) -> ran.countDown()));
    var sourceId = host.connect();
    host.server().closeClientConnection();
    awaitRuntimeState(host.manager(), sourceId, ConnectorState.DISCONNECTED);

    dispatch(sourceId, KIND, "file-1", "{}");
    host.lanes().wake(sourceId);
    host.lanes().sweep();

    assertThat(ran.await(QUIET.toMillis(), TimeUnit.MILLISECONDS)).isFalse();
    var waiting = task(sourceId).orElseThrow();
    assertThat(waiting.state()).isEqualTo(PENDING);
    assertThat(waiting.attempts()).isZero();

    host.reconciler().reconcileOnce();

    assertThat(ran.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
    awaitNoTask(sourceId);
  }

  @Test
  void aConnectionStoppedForGoodHandsItsRunningTaskBackWithItsAttemptNotCounted() throws Exception {
    var running = new CountDownLatch(1);
    var interrupted = new AtomicInteger();
    var host = host(blockingHandler(running, new CountDownLatch(1), interrupted));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");
    host.lanes().wake(sourceId);
    assertThat(running.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    ConnectComponentDatabaseSupport.setSocketSourceAssignedInstance(sourceId, OTHER_INSTANCE);
    host.reconciler().reconcileOnce();

    var handedBack = awaitTask(sourceId, task -> PENDING.equals(task.state()));
    assertThat(handedBack.attempts()).isZero();
    assertThat(handedBack.claimedBy()).isNull();
    assertThat(interrupted).hasValue(1);
  }

  // What a task can do

  @Test
  void aTaskPublishesAsItsConnectionAndKeepsFilesInItsStore() throws Exception {
    var read = new CopyOnWriteArrayList<byte[]>();
    var host =
        host(
            new StubTaskHandler(
                NATIVE_SCHEMA,
                KIND,
                (context, _) -> {
                  context.ingress().publish("from-the-task".getBytes());
                  var files = context.files();
                  var id = files.put(new ByteArrayInputStream(new byte[] {7, 8, 9}));
                  try (var opened = files.open(id)) {
                    read.add(opened.readAllBytes());
                  }
                }));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");

    host.lanes().wake(sourceId);

    assertThat(broker.awaitMessage(AWAIT)).isEqualTo("from-the-task".getBytes());
    awaitNoTask(sourceId);
    assertThat(read).singleElement().isEqualTo(new byte[] {7, 8, 9});
  }

  /** The Processor records them for the connection while it is bound to the integration. */
  @Test
  void aTaskReportsGroupChangesAsItsConnectionsIntegrations() throws Exception {
    var changes = List.of(GroupChange.retire("beans"));
    var host =
        host(
            new StubTaskHandler(
                NATIVE_SCHEMA, KIND, (context, _) -> context.groupChanges().report(changes)));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");

    host.lanes().wake(sourceId);

    awaitNoTask(sourceId);
    verify(hostRecords).reportGroupChanges(sourceId, NATIVE_SCHEMA.integration().id(), changes);
  }

  /** The channel writes through the connector running the connection when the write starts. */
  @Test
  void aTaskSendingAfterItsConnectionRestartedReachesTheNewConnection() throws Exception {
    var running = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    var host =
        host(
            new StubTaskHandler(
                NATIVE_SCHEMA,
                KIND,
                (context, _) -> {
                  running.countDown();
                  assertThat(release.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
                  context.channel().send(UPSTREAM);
                }));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");
    host.lanes().wake(sourceId);
    assertThat(running.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    host.manager().stopToRestart(sourceId);
    host.reconciler().reconcileOnce();
    host.server().awaitClientCount(2, AWAIT);
    awaitRuntimeState(host.manager(), sourceId, ConnectorState.CONNECTED);
    release.countDown();

    assertThat(host.server().awaitReceivedBytes(UPSTREAM.length, AWAIT)).isEqualTo(UPSTREAM);
    awaitNoTask(sourceId);
  }

  /**
   * The access mode governs the map features Core pushes, not the integration's protocol messages:
   * a connection that may only read still answers what its upstream sends it.
   */
  @Test
  void aTaskOnAConnectionThatMayNotWriteStillSendsWhilePushesAreRefused() throws Exception {
    var host =
        host(
            new StubTaskHandler(
                NATIVE_SCHEMA, KIND, (context, _) -> context.channel().send(UPSTREAM)));
    var sourceId = host.connect(AccessMode.READ);
    assertThatIllegalStateException()
        .isThrownBy(() -> host.manager().push(sourceId, UPSTREAM))
        .withMessageContaining("access mode");
    dispatch(sourceId, KIND, "file-1", "{}");

    host.lanes().wake(sourceId);

    assertThat(host.server().awaitReceivedBytes(UPSTREAM.length, AWAIT)).isEqualTo(UPSTREAM);
    awaitNoTask(sourceId);
  }

  /**
   * Interrupting the task at its time limit stops it waiting, never the write: a socket write
   * interrupted on a virtual thread would close the socket.
   */
  @Test
  void aTaskTimingOutDuringASendLeavesTheConnectionOpenAndTheWriteGoesOn() throws Exception {
    var stopped = new CountDownLatch(1);
    var host =
        host(
            new StubTaskHandler(
                    NATIVE_SCHEMA,
                    KIND,
                    (context, _) -> {
                      try {
                        context.channel().send(MORE_THAN_SOCKET_BUFFERS);
                      } catch (InterruptedIOException stoppedWaiting) {
                        stopped.countDown();
                        throw stoppedWaiting;
                      }
                    })
                .limitedTo(Duration.ofMillis(300)));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");

    host.lanes().wake(sourceId);

    assertThat(stopped.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
    awaitRuntimeState(host.manager(), sourceId, ConnectorState.CONNECTED);
    assertThat(host.server().awaitReceivedBytes(MORE_THAN_SOCKET_BUFFERS.length, AWAIT))
        .isEqualTo(MORE_THAN_SOCKET_BUFFERS);
  }

  /** A write its upstream never reads holds every other write back, so the connection restarts. */
  @Test
  void aWriteTheUpstreamNeverReadsRestartsTheConnectionAfterTheSendTimeout() throws Exception {
    sendTimeout = Duration.ofMillis(500);
    var failures = new CopyOnWriteArrayList<IOException>();
    var host =
        host(
            new StubTaskHandler(
                NATIVE_SCHEMA,
                KIND,
                (context, _) -> {
                  try {
                    context.channel().send(MORE_THAN_SOCKET_BUFFERS);
                  } catch (IOException stalled) {
                    failures.add(stalled);
                  }
                }));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");

    host.lanes().wake(sourceId);

    host.server().awaitClientCount(2, AWAIT);
    awaitRuntimeState(host.manager(), sourceId, ConnectorState.CONNECTED);
    await(() -> !failures.isEmpty(), "the stalled write to fail its task's send");
    awaitNoTask(sourceId);
  }

  @Test
  void aTaskSendsOnItsConnectionsSocket() throws Exception {
    var host =
        host(
            new StubTaskHandler(
                NATIVE_SCHEMA, KIND, (context, _) -> context.channel().send(UPSTREAM)));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "ack-1", "{}");

    host.lanes().wake(sourceId);

    assertThat(host.server().awaitReceivedBytes(UPSTREAM.length, AWAIT)).isEqualTo(UPSTREAM);
    awaitNoTask(sourceId);
  }

  @Test
  void aSendOnAConnectionThatDroppedFailsAndItsTaskIsTriedAgain() throws Exception {
    var running = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    var refused = new AtomicReference<Exception>();
    var host =
        host(
            new StubTaskHandler(
                NATIVE_SCHEMA,
                KIND,
                (context, _) -> {
                  running.countDown();
                  release.await();
                  try {
                    context.channel().send(UPSTREAM);
                  } catch (IllegalStateException | IOException notConnected) {
                    refused.set(notConnected);
                    throw notConnected;
                  }
                }));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "ack-1", "{}");
    host.lanes().wake(sourceId);
    assertThat(running.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    host.server().closeClientConnection();
    awaitRuntimeState(host.manager(), sourceId, ConnectorState.DISCONNECTED);
    release.countDown();

    awaitTask(sourceId, task -> PENDING.equals(task.state()) && task.attempts() == 1);
    assertThat(refused.get()).isInstanceOf(IllegalStateException.class);
  }

  @Test
  void aTaskKeepsItsIntegrationsExtensionRecordsWithinTheHostsLimits() throws Exception {
    var refusals = new CopyOnWriteArrayList<String>();
    var kept = new CopyOnWriteArrayList<String>();
    var host =
        host(
            new StubTaskHandler(
                NATIVE_SCHEMA,
                KIND,
                (context, _) -> {
                  var records = context.records(EXTENSION);
                  records.put("files", "one", Map.of("n", 1), ExpectedRevision.absent());
                  records.put("files", "two", Map.of("n", 2), ExpectedRevision.absent());
                  try {
                    records.put("files", "three", Map.of("n", 3), ExpectedRevision.absent());
                  } catch (ConnectionExtensionException refused) {
                    refusals.add(refused.code().orElseThrow());
                  }
                  records.list("files").forEach(stored -> kept.add(stored.key()));
                }));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");

    host.lanes().wake(sourceId);

    awaitNoTask(sourceId);
    assertThat(refusals).containsExactly(ConnectionRecords.LIMIT_EXCEEDED);
    assertThat(kept).containsExactly("one", "two");
    // Only the stored records announce a change; the refused one stored nothing.
    verify(nudges, times(2)).publish(SocketReconciliationNudge.recordsChanged(EXTENSION));
    assertThat(
            ConnectComponentDatabaseSupport.jdbc()
                .queryForList(
                    """
                    SELECT record_key FROM profiles.connection_integration_records
                     WHERE source_id = :sourceId AND extension_id = :extension
                       AND integration_id = :integration AND created_by IS NULL
                    """,
                    Map.of(
                        "sourceId",
                        sourceId,
                        "extension",
                        EXTENSION,
                        "integration",
                        NATIVE_SCHEMA.integration().id()),
                    String.class))
        .containsExactlyInAnyOrder("one", "two");
  }

  @Test
  void aTaskWritesNoRecordOnceItsConnectionIsArchived() throws Exception {
    var refused =
        recordWriteRefusedAfter(
            sourceId ->
                ConnectComponentDatabaseSupport.archiveSocketSource(sourceId, UUID.randomUUID()));

    assertThat(refused.reason()).isEqualTo(ConnectionRefusal.DELETED);
  }

  @Test
  void aTaskWritesNoRecordOnceItsConnectionMovedToAnotherIntegration() throws Exception {
    var refused = recordWriteRefusedAfter(ConnectionTaskComponentIT::moveToAnotherIntegration);

    assertThat(refused.reason()).isEqualTo(ConnectionRefusal.REBOUND);
  }

  /** The file a task stored as its connection moved is deleted again, as the move deleted it. */
  @Test
  void aTaskKeepsNoFileOnceItsConnectionMovedToAnotherIntegration() throws Exception {
    var running = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    var refusals = new CopyOnWriteArrayList<ConnectionRefusedException>();
    var host =
        host(
            new StubTaskHandler(
                NATIVE_SCHEMA,
                KIND,
                (context, _) -> {
                  running.countDown();
                  release.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
                  try {
                    context.files().put(new ByteArrayInputStream(new byte[] {1}));
                  } catch (ConnectionRefusedException refused) {
                    refusals.add(refused);
                  }
                }));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");
    host.lanes().wake(sourceId);
    assertThat(running.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    moveToAnotherIntegration(sourceId);
    release.countDown();

    await(() -> !refusals.isEmpty(), "the moved connection to refuse the file");
    assertThat(refusals.getFirst().reason()).isEqualTo(ConnectionRefusal.REBOUND);
    assertThat(blobs).isEmpty();
  }

  /**
   * Moves the connection to another integration as the move does: its tasks go with it, and the
   * task already running goes on.
   */
  private static void moveToAnotherIntegration(UUID sourceId) {
    jdbc(
        "DELETE FROM profiles.connection_task WHERE source_id = :sourceId",
        Map.of("sourceId", sourceId));
    ConnectComponentDatabaseSupport.setSocketSourceIntegration(
        sourceId, new IntegrationConnectionSchemaReference(UUID.randomUUID(), 1));
  }

  /**
   * What refused a task's record write, once the change was made to its connection while the task
   * ran; nothing of the write was kept.
   */
  private ConnectionRefusedException recordWriteRefusedAfter(Consumer<UUID> change)
      throws Exception {
    var running = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    var refusals = new CopyOnWriteArrayList<ConnectionRefusedException>();
    var host =
        host(
            new StubTaskHandler(
                NATIVE_SCHEMA,
                KIND,
                (context, _) -> {
                  running.countDown();
                  release.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
                  try {
                    context
                        .records(EXTENSION)
                        .put("files", "one", Map.of("n", 1), ExpectedRevision.absent());
                  } catch (ConnectionRefusedException refused) {
                    refusals.add(refused);
                  }
                }));
    var sourceId = host.connect();
    dispatch(sourceId, KIND, "file-1", "{}");
    host.lanes().wake(sourceId);
    assertThat(running.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    change.accept(sourceId);
    release.countDown();

    await(() -> !refusals.isEmpty(), "the changed connection to refuse the write");
    assertThat(
            ConnectComponentDatabaseSupport.jdbc()
                .queryForObject(
                    "SELECT count(*) FROM profiles.connection_integration_records"
                        + " WHERE source_id = :sourceId",
                    Map.of("sourceId", sourceId),
                    Integer.class))
        .isZero();
    return refusals.getFirst();
  }

  // Harness

  /** A connection's Connect side: its lanes, manager and reconciler, and its TCP peer. */
  private record Host(
      ConnectionTaskLanes lanes,
      ConnectionManager manager,
      DesiredOwnershipReconciler reconciler,
      TcpTestServer server,
      ConnectionSpec spec,
      ObjectMapper objectMapper) {

    /** A connection that reads and writes, as one whose tasks answer upstream does. */
    void seed(UUID sourceId) {
      seed(sourceId, AccessMode.READ_WRITE);
    }

    void seed(UUID sourceId, AccessMode access) {
      ConnectComponentDatabaseSupport.seedSocketSource(
          sourceId, "alpha", spec, access, true, INSTANCE, objectMapper);
    }

    UUID connect() throws Exception {
      return connect(AccessMode.READ_WRITE);
    }

    UUID connect(AccessMode access) throws Exception {
      var sourceId = UUID.randomUUID();
      seed(sourceId, access);
      reconciler.reconcileOnce();
      awaitRuntimeState(manager, sourceId, ConnectorState.CONNECTED);
      server.awaitClient(AWAIT);
      return sourceId;
    }
  }

  /**
   * What the test's connections lend their capabilities: their files in memory, their records in
   * the component database, and Group Change reports recorded by the test.
   */
  private ConnectionResourceSupport resources(ConnectionWrites writes) {
    var jdbc = ConnectComponentDatabaseSupport.jdbc();
    var transactions =
        new TransactionTemplate(
            new DataSourceTransactionManager(jdbc.getJdbcTemplate().getDataSource()));
    var guard = new JdbcConnectionWriteGuard(jdbc.getJdbcTemplate());
    var guardedWrites = new TransactionalGuardedConnectionWrites(guard, transactions);
    return new ConnectionResourceSupport(
        mock(SecretReader.class),
        new RawBytesEventHandler(broker),
        hostRecords,
        new KafkaImportPublisher(broker, objectMapper),
        new ConnectionFileStoresUsecase(
            new BlobConnectionFileStorage(inMemoryBlobClient(blobs)), guardedWrites),
        mock(ConnectionMediaStores.class),
        new ExtensionRecordsUsecase(
            new ConnectionRecordStores(
                new JdbcConnectionRecordGateway(jdbc, objectMapper),
                guardedWrites,
                RECORD_LIMITS,
                nudges)),
        new TaskDispatchUsecase(
            new ConnectionTaskDispatcher(
                new JdbcConnectionTaskStore(
                    jdbc.getJdbcTemplate(),
                    guard,
                    new ConnectionTaskPayloads(objectMapper),
                    transactions))),
        new ChannelWrites(writes, sendTimeout));
  }

  /** Writes through the connection manager, built after the resources its connectors use. */
  private static ConnectionWrites managedBy(AtomicReference<ConnectionManager> manager) {
    return new ConnectionWrites() {
      @Override
      public void send(UUID sourceId, byte[] payload) throws IOException {
        manager.get().send(sourceId, payload);
      }

      @Override
      public void restart(UUID sourceId, Throwable reason) {
        manager.get().restart(sourceId, reason);
      }
    };
  }

  private Host host(StubTaskHandler... handlers) throws IOException {
    var lanes =
        new ConnectionTaskLanes(
            new RunConnectionTasksUsecase(
                new JdbcConnectionTaskQueue(ConnectComponentDatabaseSupport.jdbc()),
                INSTANCE,
                TASKS.getTimeLimit(),
                TASKS.getMaxAttempts(),
                TASKS.getBackoffBase(),
                TASKS.getBackoffMax(),
                TASKS.getClaimMargin()),
            TASKS.getPerConnection(),
            TASKS.getPerInstance(),
            new ConnectionTaskAttempts(
                new ConnectionTaskPayloads(objectMapper), CapabilityTestSupport.invocation()));
    openedLanes.add(lanes);
    var running = new AtomicReference<ConnectionManager>();
    var manager = connectionManager(List.of(handlers), lanes, resources(managedBy(running)));
    running.set(manager);
    var desiredRepository =
        ConnectComponentDatabaseSupport.desiredSocketSourceRepository(objectMapper);
    var lifecycle =
        new ConnectionLifecycleService(
            manager,
            desiredRepository,
            new DefaultConnectorListener(new RawBytesEventHandler(broker)),
            INSTANCE);
    var reconciler =
        new DesiredOwnershipReconciler(
            manager,
            desiredRepository,
            lifecycle,
            INSTANCE,
            Duration.ZERO,
            _ -> Map.of(),
            DesiredStateOutagePolicy.continueExisting());
    var server = fixture.startTcpServer();
    return new Host(
        lanes, manager, reconciler, server, fixture.tcpSpec(server.port()), objectMapper);
  }

  /** Runs until released, counting an interruption, so a test can act while it runs. */
  private static StubTaskHandler blockingHandler(
      CountDownLatch running, CountDownLatch release, AtomicInteger interrupted) {
    return new StubTaskHandler(
        NATIVE_SCHEMA,
        KIND,
        (_, _) -> {
          running.countDown();
          try {
            if (!release.await(AWAIT.toMillis() * 4, TimeUnit.MILLISECONDS)) {
              throw new IllegalStateException("never released");
            }
          } catch (InterruptedException e) {
            interrupted.incrementAndGet();
            throw e;
          }
        });
  }

  // The task table

  private record StoredTask(String state, int attempts, String claimedBy, double secondsUntilDue) {}

  private static void dispatch(UUID sourceId, String kind, String key, String payloadJson) {
    jdbc(
        """
        INSERT INTO profiles.connection_task
            (id, source_id, integration_id, kind, dedupe_key, payload, next_attempt_at,
             created_at)
        VALUES (:id, :sourceId, :integrationId, :kind, :key, CAST(:payload AS jsonb), now(),
                now())
        """,
        Map.of(
            "id",
            UUID.randomUUID(),
            "sourceId",
            sourceId,
            "integrationId",
            NATIVE_SCHEMA.integration().id(),
            "kind",
            kind,
            "key",
            key,
            "payload",
            payloadJson));
  }

  private static void makeDue(UUID sourceId) {
    jdbc(
        "UPDATE profiles.connection_task SET next_attempt_at = now() WHERE source_id = :sourceId",
        Map.of("sourceId", sourceId));
  }

  /** The connection's task, claimed under that instance's name with its first attempt counted. */
  private static void claimUntilFarOff(UUID sourceId, String instance) {
    jdbc(
        """
        UPDATE profiles.connection_task
           SET state = 'RUNNING', attempts = 1, claimed_by = :instance,
               claimed_until = now() + interval '31 minutes'
         WHERE source_id = :sourceId
        """,
        Map.of("instance", instance, "sourceId", sourceId));
  }

  private static Optional<StoredTask> task(UUID sourceId) {
    var rows =
        ConnectComponentDatabaseSupport.jdbc()
            .query(
                """
                SELECT state, attempts, claimed_by,
                       EXTRACT(EPOCH FROM next_attempt_at - now())::float8 AS until_due
                  FROM profiles.connection_task
                 WHERE source_id = :sourceId
                """,
                new MapSqlParameterSource("sourceId", sourceId),
                (row, _) ->
                    new StoredTask(
                        row.getString("state"),
                        row.getInt("attempts"),
                        row.getString("claimed_by"),
                        row.getDouble("until_due")));
    assertThat(rows).hasSizeLessThanOrEqualTo(1);
    return rows.stream().findFirst();
  }

  private static void awaitRuntimeState(
      ConnectionManager manager, UUID sourceId, ConnectorState expected)
      throws InterruptedException {
    await(
        () ->
            manager.getRuntime(sourceId).filter(runtime -> runtime.state() == expected).isPresent(),
        sourceId + " to reach " + expected);
  }

  private static StoredTask awaitTask(UUID sourceId, Predicate<StoredTask> condition)
      throws InterruptedException {
    var found = new ArrayList<StoredTask>();
    await(
        () -> {
          found.clear();
          task(sourceId).filter(condition).ifPresent(found::add);
          return !found.isEmpty();
        },
        "a task of " + sourceId + " matching the condition");
    return found.getFirst();
  }

  private static void awaitNoTask(UUID sourceId) throws InterruptedException {
    await(() -> taskCount(sourceId) == 0, "no task left for " + sourceId);
  }

  private static int taskCount(UUID sourceId) {
    return ConnectComponentDatabaseSupport.jdbc()
        .queryForObject(
            "SELECT count(*) FROM profiles.connection_task WHERE source_id = :sourceId",
            new MapSqlParameterSource("sourceId", sourceId),
            Integer.class);
  }

  private static void await(BooleanSupplier condition, String description)
      throws InterruptedException {
    var deadline = System.nanoTime() + AWAIT.toNanos();
    while (!condition.getAsBoolean()) {
      if (System.nanoTime() > deadline) {
        throw new AssertionError("Timed out waiting for " + description);
      }
      Thread.sleep(20);
    }
  }

  private static void jdbc(String sql, Map<String, ?> parameters) {
    ConnectComponentDatabaseSupport.jdbc().update(sql, parameters);
  }

  /** Native connections running the handlers, their tasks on the lanes. */
  private static ConnectionManager connectionManager(
      List<StubTaskHandler> handlers,
      ConnectionTaskLanes lanes,
      ConnectionResourceSupport resources) {
    var connectProperties = new ConnectProperties();
    connectProperties.getSocket().setReadTimeoutSeconds(1);
    var registry =
        new ConnectorRegistry(
            TcpFactoryTestAccess.tcpConnectorFactory(
                mock(ConnectionStore.class),
                connectProperties,
                new TcpFramingResolver(
                    new ConnectionMappingRegistry(
                        List.of(NATIVE_SCHEMA),
                        List.of(new NativeConnectionMappingContribution(NATIVE_SCHEMA))),
                    connectProperties.getSocket())),
            new UdpConnectorFactory(),
            mock(ConnectorFactory.class),
            new ConnectionBehaviorRegistry(List.of(NATIVE_SCHEMA), handlers),
            new ConnectionSettingsRegistry(List.of(NATIVE_SCHEMA), List.of()),
            new ConnectionBehaviorRuntime(
                TIMER, BEHAVIOR_EXECUTOR, noActionSupport(), resources, lanes, Clock.systemUTC()));
    return new ConnectionManager(
        registry,
        INSTANCE,
        null,
        null,
        NoopAccessModeTransitionRecorder.INSTANCE,
        NoopIntegrationAvailabilityRecorder.INSTANCE);
  }

  /** Blob storage kept in the given map, as the file store's provider. */
  private static BlobClient inMemoryBlobClient(Map<String, byte[]> blobs) {
    var client = mock(BlobClient.class);
    doAnswer(
            invocation -> {
              try (InputStream content = invocation.getArgument(1)) {
                blobs.put(invocation.getArgument(0), content.readAllBytes());
              }
              return null;
            })
        .when(client)
        .upload(anyString(), any(InputStream.class));
    when(client.download(anyString()))
        .thenAnswer(invocation -> new ByteArrayInputStream(blobs.get(invocation.getArgument(0))));
    doAnswer(invocation -> blobs.remove(invocation.<String>getArgument(0)))
        .when(client)
        .delete(anyString());
    return client;
  }
}
