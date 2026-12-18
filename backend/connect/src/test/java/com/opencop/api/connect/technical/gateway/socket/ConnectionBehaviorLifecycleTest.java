// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import static com.opencop.api.connect.technical.gateway.resource.ConnectionResourceTestSupport.noResources;
import static com.opencop.api.connect.technical.gateway.resource.ConnectionResourceTestSupport.resources;
import static com.opencop.api.connect.technical.gateway.socket.OnConnectActionTestSupport.context;
import static com.opencop.api.connect.technical.gateway.socket.OnConnectActionTestSupport.noActionSupport;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import com.opencop.api.connect.business.connector.ConnectorListener;
import com.opencop.api.connect.business.model.task.ClaimedConnectionTask;
import com.opencop.api.connect.business.model.task.TaskAttemptOutcome;
import com.opencop.api.connect.ports.gateway.hostrecord.HostRecordPublisher;
import com.opencop.api.connect.ports.usecase.connection.ConnectionWrites;
import com.opencop.api.connect.ports.usecase.task.RunConnectionTasks;
import com.opencop.api.connect.ports.usecase.task.TaskHandlerCalls;
import com.opencop.api.connect.technical.gateway.capability.CapabilityTestSupport;
import com.opencop.api.connect.technical.gateway.task.ConnectionTaskAttempts;
import com.opencop.api.connect.technical.gateway.task.ConnectionTaskLanes;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan;
import com.opencop.core.sdk.business.model.integration.connection.settings.NoConnectionSettings;
import com.opencop.core.sdk.ports.gateway.socket.ConnectorState;
import com.opencop.core.sdk.ports.integration.connection.behavior.ConnectionBehaviorContribution;
import com.opencop.core.sdk.technical.gateway.db.task.ConnectionTaskPayloads;
import com.opencop.core.sdk.testing.integration.connection.behavior.ConnectionBehaviorRegistryFixture;
import com.opencop.core.sdk.testing.integration.connection.behavior.TestConnectionSchema;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubOnConnectAction;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubOnConnectBehavior;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubReceiveIdleReconnectBehavior;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubRecurringBehavior;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler;
import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import tools.jackson.databind.ObjectMapper;

/**
 * What a connection's connector starts and stops as it connects, swaps its plan, drops and closes:
 * its message runners, its on-connect actions and its task lane, and the events its listeners see.
 */
@Timeout(10)
class ConnectionBehaviorLifecycleTest {

  private static final UUID SOURCE_ID = UUID.fromString("3d1f6a2b-8c4e-4b7a-9e15-2a6c8d0f4b31");
  private static final UUID PROBE_ID = UUID.fromString("9a7e2c51-4d3b-4f86-b0e2-6c1d8f5a3e27");
  private static final TestConnectionSchema SCHEMA =
      new TestConnectionSchema(
          OnConnectActionTestSupport.INTEGRATION_ID, 1, "Test", "Test integration");
  private static final Instant CONNECTED_AT = Instant.parse("2026-11-05T12:00:00Z");
  private static final Duration AWAIT = Duration.ofSeconds(2);
  private static final Duration POLL = Duration.ofMillis(10);
  private static final Duration ATTEMPT_LIMIT = Duration.ofSeconds(5);
  private static final Duration REFRESH_DELAY = Duration.ofSeconds(20);
  private static final Duration KEEPALIVE_DELAY = Duration.ofSeconds(30);
  private static final Duration SWAPPED_REFRESH_DELAY = Duration.ofSeconds(45);
  private static final Duration IDLE_RECONNECT = Duration.ofSeconds(10);
  // Room for a claim while a task runs, so a bound lane always claims when woken.
  private static final int TASKS_PER_CONNECTION = 2;
  private static final int TASKS_PER_INSTANCE = 4;
  private static final String ANNOUNCE_BEHAVIOR = "announce";
  private static final String REFRESH_BEHAVIOR = "refresh";
  private static final String KEEPALIVE_BEHAVIOR = "keepalive";
  private static final byte ANNOUNCE = 1;
  private static final byte SWAPPED_ANNOUNCE = 2;
  private static final byte REFRESH = 11;
  private static final byte SWAPPED_REFRESH = 12;
  private static final byte KEEPALIVE = 21;
  private static final byte FROM_RUNTIME = 30;
  private static final byte FROM_TASK = 40;
  private static final String KIND = "work";
  private static final String SWAPPED_KIND = "other-work";
  private static final String DROPPED = "DROPPED";
  private static final String ACTION_ENTERED = "entered";
  private static final String ACTION_INTERRUPTED = "interrupted";
  private static final ConnectionTaskLanes.Binding PROBE_BINDING =
      new ConnectionTaskLanes.Binding(
          noResources().forConnection(PROBE_ID, SCHEMA.reference(), context(PROBE_ID).spec()),
          Map.of());

  private final ControllableScheduler scheduler = new ControllableScheduler();
  private final MutableClock clock = new MutableClock(CONNECTED_AT);
  private final List<Throwable> uncaught = new CopyOnWriteArrayList<>();
  private final ExecutorService executor =
      Executors.newThreadPerTaskExecutor(
          Thread.ofVirtual()
              .uncaughtExceptionHandler((_, failure) -> uncaught.add(failure))
              .factory());
  private final RecordingRawSocketConnector raw = new RecordingRawSocketConnector(SOURCE_ID);
  private final QueuedTaskRuns taskRuns = new QueuedTaskRuns();
  private final ConnectionTaskLanes lanes =
      new ConnectionTaskLanes(
          taskRuns,
          TASKS_PER_CONNECTION,
          TASKS_PER_INSTANCE,
          new ConnectionTaskAttempts(
              new ConnectionTaskPayloads(new ObjectMapper()), CapabilityTestSupport.invocation()));
  private final Lifecycle lifecycle = new Lifecycle();
  private final BlockingQueue<String> actionEvents = new LinkedBlockingQueue<>();
  private final CountDownLatch release = new CountDownLatch(1);

  /** What still ran when the raw socket reported it stopped, before the connector heard it. */
  private record AtSocketClose(int timers, Boolean laneClaims) {}

  @AfterEach
  void shutDown() {
    release.countDown();
    lanes.close();
    executor.close();
    scheduler.shutdownNow();
  }

  @Test
  void connectingAnnouncesArmsTheRunnersRunsTheActionsAndBindsTheTaskLane() throws Exception {
    var connector =
        openSession(plan(announce(ANNOUNCE), refresh(), blockingAction(), handler(KIND)));

    connector.start();

    assertThat(lifecycle.events()).containsExactly("state:CONNECTED");
    assertThat(raw.sentPayloads()).containsExactly(new byte[] {ANNOUNCE});
    assertThat(scheduler.pendingDelays()).containsExactly(REFRESH_DELAY);
    assertNextActionEvent(ACTION_ENTERED);
    taskRuns.queue(SOURCE_ID, KIND);
    lanes.wake(SOURCE_ID);
    assertThat(taskRuns.nextSettled()).isEqualTo(settled(KIND, TaskAttemptOutcome.SUCCEEDED));
    assertThat(taskRuns.claimedFor()).containsOnly(SCHEMA.integrationId());
  }

  @Test
  void aConnectionThatDropsStopsItsRunnersItsActionAndItsTaskLane() throws Exception {
    var connector = openSession(plan(refresh(), blockingAction(), handler(KIND)));
    connector.start();
    assertNextActionEvent(ACTION_ENTERED);

    raw.emitState(ConnectorState.DISCONNECTED);

    assertThat(lifecycle.events()).containsExactly("state:CONNECTED", "state:DISCONNECTED");
    assertThat(connector.state()).isEqualTo(ConnectorState.DISCONNECTED);
    assertThat(scheduler.pendingDelays()).isEmpty();
    assertNextActionEvent(ACTION_INTERRUPTED);
    assertThat(laneClaimsWhenWoken()).isFalse();
  }

  @Test
  void aConnectEventReachingAStoppedConnectorStartsNothingAndNeverBindsItsTaskLane() {
    var connector = openSession(plan(announce(ANNOUNCE), refresh(), handler(KIND)));
    connector.start();
    connector.stop();

    raw.emitState(ConnectorState.CONNECTED);

    assertThat(laneClaimsWhenWoken()).isFalse();
    assertThat(raw.sentPayloads()).containsExactly(new byte[] {ANNOUNCE});
    assertThat(scheduler.pendingDelays()).isEmpty();
    // The listeners still hear such a connect event, after the stop.
    assertThat(lifecycle.events())
        .containsExactly("state:CONNECTED", "state:STOPPED", "state:CONNECTED");
  }

  @Test
  void anExplicitStopCancelsTheRunnersActionAndTaskLaneBeforeTheSocketCloses() throws Exception {
    var atSocketClose = watchSocketClose();
    var connector = openSession(plan(refresh(), blockingAction(), handler(KIND)));
    connector.start();
    assertNextActionEvent(ACTION_ENTERED);

    assertThat(connector.stop()).isTrue();

    assertThat(atSocketClose).hasValue(new AtSocketClose(0, false));
    assertThat(lifecycle.events()).containsExactly("state:CONNECTED", "state:STOPPED");
    assertThat(connector.state()).isEqualTo(ConnectorState.STOPPED);
    assertNextActionEvent(ACTION_INTERRUPTED);
  }

  @Test
  void aFatalBehaviorStopsEverythingBeforeTheSocketClosesThenFailsTheConnector() throws Exception {
    var fatal = new AssertionError("fatal refresh");
    var atSocketClose = watchSocketClose();
    var connector =
        openSession(
            plan(
                new StubRecurringBehavior(
                    SCHEMA,
                    REFRESH_BEHAVIOR,
                    (_, _) -> {
                      throw fatal;
                    },
                    REFRESH_DELAY),
                keepalive(),
                blockingAction(),
                handler(KIND)));
    connector.start();
    assertNextActionEvent(ACTION_ENTERED);

    scheduler.runNext(REFRESH_DELAY);

    assertThat(lifecycle.awaitEvents(3)).isTrue();
    assertThat(atSocketClose).hasValue(new AtSocketClose(0, false));
    assertThat(lifecycle.events()).containsExactly("state:CONNECTED", "error", "state:FAILED");
    assertThat(connector.state()).isEqualTo(ConnectorState.FAILED);
    assertThat(raw.state()).isEqualTo(ConnectorState.STOPPED);
    assertThat(scheduler.pendingDelays()).isEmpty();
    assertNextActionEvent(ACTION_INTERRUPTED);
    awaitUncaught();
    assertThat(uncaught).containsExactly(fatal);
  }

  @Test
  void anIdleReconnectStopsEverythingBeforeTheSocketClosesThenReportsTheDropAndAsksForARestart()
      throws Exception {
    var atSocketClose = watchSocketClose();
    var connector =
        openSession(
            plan(
                new StubReceiveIdleReconnectBehavior(SCHEMA, "reconnect", IDLE_RECONNECT),
                keepalive(),
                blockingAction(),
                handler(KIND)));
    connector.start();
    assertNextActionEvent(ACTION_ENTERED);

    clock.set(CONNECTED_AT.plus(IDLE_RECONNECT));
    scheduler.runNext(IDLE_RECONNECT);

    assertThat(lifecycle.awaitEvents(3)).isTrue();
    assertThat(atSocketClose).hasValue(new AtSocketClose(0, false));
    assertThat(lifecycle.events())
        .containsExactly("state:CONNECTED", "state:DISCONNECTED", "restart");
    assertThat(connector.state()).isEqualTo(ConnectorState.DISCONNECTED);
    assertThat(raw.state()).isEqualTo(ConnectorState.STOPPED);
    assertThat(scheduler.pendingDelays()).isEmpty();
    assertNextActionEvent(ACTION_INTERRUPTED);
  }

  @Test
  void aPlanSwapWhileConnectedReplacesTheRunnersAndTheActionAndRebindsTheTaskLane()
      throws Exception {
    var connector =
        openSession(plan(announce(ANNOUNCE), refresh(), blockingAction(), handler(KIND)));
    connector.start();
    assertNextActionEvent(ACTION_ENTERED);

    var swapped =
        connector.applyPlan(
            plan(
                announce(SWAPPED_ANNOUNCE),
                swappedRefresh(),
                blockingAction(),
                handler(SWAPPED_KIND)),
            NoConnectionSettings.INSTANCE,
            List.of());

    assertThat(swapped).isTrue();
    assertThat(raw.awaitSentCount(2, AWAIT)).isTrue();
    assertThat(raw.sentPayloads())
        .containsExactly(new byte[] {ANNOUNCE}, new byte[] {SWAPPED_ANNOUNCE});
    assertThat(scheduler.pendingDelays()).containsExactly(SWAPPED_REFRESH_DELAY);
    assertNextActionEvent(ACTION_INTERRUPTED);
    assertNextActionEvent(ACTION_ENTERED);
    assertThat(lifecycle.events()).containsExactly("state:CONNECTED");
    assertThat(connector.state()).isEqualTo(ConnectorState.CONNECTED);
    taskRuns.queue(SOURCE_ID, KIND);
    taskRuns.queue(SOURCE_ID, SWAPPED_KIND);
    lanes.wake(SOURCE_ID);
    // A task of a kind the new plan no longer handles waits, rather than being dropped.
    assertThat(taskRuns.nextSettled())
        .isEqualTo(settled(SWAPPED_KIND, TaskAttemptOutcome.SUCCEEDED));
    assertThat(taskRuns.waiting(SOURCE_ID)).containsExactly(KIND);

    connector.applyPlan(
        plan(swappedRefresh(), blockingAction(), handler(KIND)),
        NoConnectionSettings.INSTANCE,
        List.of());
    lanes.wake(SOURCE_ID);

    assertThat(taskRuns.nextSettled()).isEqualTo(settled(KIND, TaskAttemptOutcome.SUCCEEDED));
    assertThat(taskRuns.waiting(SOURCE_ID)).isEmpty();
  }

  @Test
  void aConnectionThatDropsAfterASwapStopsTheSwappedPlansRunnersActionAndTaskLane()
      throws Exception {
    var connector = openSession(plan(refresh(), handler(KIND)));
    connector.start();
    connector.applyPlan(
        plan(swappedRefresh(), blockingAction(), handler(SWAPPED_KIND)),
        NoConnectionSettings.INSTANCE,
        List.of());
    assertNextActionEvent(ACTION_ENTERED);

    raw.emitState(ConnectorState.DISCONNECTED);

    assertThat(lifecycle.events()).containsExactly("state:CONNECTED", "state:DISCONNECTED");
    assertThat(scheduler.pendingDelays()).isEmpty();
    assertNextActionEvent(ACTION_INTERRUPTED);
    assertThat(laneClaimsWhenWoken()).isFalse();
  }

  @Test
  void theRuntimeWritesOnTheSocketThroughTheConnectorWhileConnected() throws Exception {
    var connector = openSession(plan());
    connector.start();

    connector.send(new byte[] {FROM_RUNTIME});

    assertThat(raw.sentPayloads()).containsExactly(new byte[] {FROM_RUNTIME});
  }

  @Test
  void aTaskWritesOnTheSocketOfTheConnectionItWasClaimedFor() throws Exception {
    var connector =
        openSession(
            plan(
                new StubTaskHandler(
                    SCHEMA, KIND, (context, _) -> context.channel().send(new byte[] {FROM_TASK}))));
    connector.start();

    taskRuns.queue(SOURCE_ID, KIND);
    lanes.wake(SOURCE_ID);

    assertThat(taskRuns.nextSettled()).isEqualTo(settled(KIND, TaskAttemptOutcome.SUCCEEDED));
    assertThat(raw.sentPayloads()).containsExactly(new byte[] {FROM_TASK});
  }

  @Test
  void aStoppedConnectorPassesAWriteToItsSocketWhichRefusesIt() {
    raw.refuseSendsUnlessConnected();
    var connector = openSession(plan());
    connector.start();
    connector.stop();

    assertThatThrownBy(() -> connector.send(new byte[] {FROM_RUNTIME}))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage(RecordingRawSocketConnector.NOT_CONNECTED);
    assertThat(raw.sentPayloads()).isEmpty();
  }

  @Test
  void aTaskStillRunningWhenItsConnectionStopsWritesThroughTheStoppedConnectorAndIsRefused()
      throws Exception {
    raw.refuseSendsUnlessConnected();
    var running = new CountDownLatch(1);
    var refused = new LinkedBlockingQueue<Exception>();
    var connector =
        openSession(
            plan(
                new StubTaskHandler(
                    SCHEMA,
                    KIND,
                    (context, _) -> {
                      running.countDown();
                      release.await();
                      try {
                        context.channel().send(new byte[] {FROM_TASK});
                      } catch (IllegalStateException refusal) {
                        refused.add(refusal);
                      }
                    })));
    connector.start();
    taskRuns.queue(SOURCE_ID, KIND);
    lanes.wake(SOURCE_ID);
    assertThat(running.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    connector.stop();
    release.countDown();

    // A task writes through the connector that claimed it, which refuses once stopped, whichever
    // connector runs the connection by then.
    assertThat(refused.poll(AWAIT.toMillis(), TimeUnit.MILLISECONDS))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage(RecordingRawSocketConnector.NOT_CONNECTED);
    assertThat(taskRuns.nextSettled()).isEqualTo(settled(KIND, TaskAttemptOutcome.SUCCEEDED));
    assertThat(raw.sentPayloads()).isEmpty();
  }

  /**
   * Notes what still runs when the raw socket reports it stopped. It listens to the raw socket
   * ahead of the connector, so it is called before the connector hears the stop.
   */
  private AtomicReference<AtSocketClose> watchSocketClose() {
    var atSocketClose = new AtomicReference<AtSocketClose>();
    raw.addListener(
        new ConnectorListener() {
          @Override
          public void onStateChange(UUID sourceId, ConnectorState state) {
            if (state == ConnectorState.STOPPED && atSocketClose.get() == null) {
              atSocketClose.set(
                  new AtSocketClose(scheduler.pendingDelays().size(), laneClaimsWhenWoken()));
            }
          }
        });
    return atSocketClose;
  }

  /**
   * Wakes the connection's lane and tells whether it claimed, as a lane claims only while bound;
   * null when its claims were not handled in time. Claims asked for earlier are handled first, so
   * one still in flight is not taken for this one.
   */
  private Boolean laneClaimsWhenWoken() {
    if (!claimsHandled()) {
      return null;
    }
    var before = taskRuns.claims(SOURCE_ID);
    lanes.wake(SOURCE_ID);
    if (!claimsHandled()) {
      return null;
    }
    return taskRuns.claims(SOURCE_ID) > before;
  }

  /**
   * Whether the claims asked for so far were handled in time. Claims run one at a time, in the
   * order they were asked for, so once another connection's lane has claimed, every earlier one
   * has.
   */
  private boolean claimsHandled() {
    var before = taskRuns.claims(PROBE_ID);
    lanes.bind(PROBE_ID, PROBE_BINDING);
    lanes.wake(PROBE_ID);
    return taskRuns.awaitClaims(PROBE_ID, before + 1);
  }

  private void assertNextActionEvent(String expected) throws InterruptedException {
    assertThat(actionEvents.poll(AWAIT.toMillis(), TimeUnit.MILLISECONDS))
        .as("the action's next event")
        .isEqualTo(expected);
  }

  private void awaitUncaught() throws InterruptedException {
    var deadline = System.nanoTime() + AWAIT.toNanos();
    while (uncaught.isEmpty() && System.nanoTime() < deadline) {
      Thread.sleep(POLL);
    }
  }

  /**
   * The session running the connection, which a task's sends reach as the connection manager routes
   * them: to the session running the connection when each write starts.
   */
  private ConnectionSession openSession(ConnectionBehaviorPlan plan) {
    var running = new AtomicReference<ConnectionSession>();
    var connector =
        new ConnectionBehaviorRuntime(
                scheduler,
                executor,
                noActionSupport(),
                resources(
                    _ -> null,
                    (_, _) -> {},
                    mock(HostRecordPublisher.class),
                    writingThrough(running)),
                lanes,
                clock)
            .openSession(
                raw,
                context(SOURCE_ID),
                OnConnectActionTestSupport.keptPlan(),
                plan,
                NoConnectionSettings.INSTANCE);
    running.set(connector);
    connector.addListener(lifecycle);
    return connector;
  }

  private static ConnectionWrites writingThrough(AtomicReference<ConnectionSession> connector) {
    return new ConnectionWrites() {
      @Override
      public void send(UUID sourceId, byte[] payload) throws IOException {
        connector.get().send(payload);
      }

      @Override
      public void restart(UUID sourceId, Throwable reason) {
        throw new AssertionError("No write of these tests stalls");
      }
    };
  }

  private static ConnectionBehaviorPlan plan(ConnectionBehaviorContribution<?>... contributions) {
    return ConnectionBehaviorRegistryFixture.registryFor(SCHEMA, contributions)
        .planFor(SCHEMA, NoConnectionSettings.INSTANCE);
  }

  private static StubOnConnectBehavior announce(byte marker) {
    return new StubOnConnectBehavior(SCHEMA, ANNOUNCE_BEHAVIOR, (_, _) -> new byte[] {marker});
  }

  private static StubRecurringBehavior refresh() {
    return new StubRecurringBehavior(
        SCHEMA, REFRESH_BEHAVIOR, (_, _) -> new byte[] {REFRESH}, REFRESH_DELAY);
  }

  private static StubRecurringBehavior swappedRefresh() {
    return new StubRecurringBehavior(
        SCHEMA, REFRESH_BEHAVIOR, (_, _) -> new byte[] {SWAPPED_REFRESH}, SWAPPED_REFRESH_DELAY);
  }

  private static StubRecurringBehavior keepalive() {
    return new StubRecurringBehavior(
        SCHEMA, KEEPALIVE_BEHAVIOR, (_, _) -> new byte[] {KEEPALIVE}, KEEPALIVE_DELAY);
  }

  private static StubTaskHandler handler(String kind) {
    return new StubTaskHandler(SCHEMA, kind, (_, _) -> {});
  }

  /** An action holding each run until released, noting when a run enters and is interrupted. */
  private StubOnConnectAction blockingAction() {
    return new StubOnConnectAction(
        SCHEMA,
        "follow",
        _ -> {
          actionEvents.add(ACTION_ENTERED);
          try {
            release.await();
          } catch (InterruptedException _) {
            actionEvents.add(ACTION_INTERRUPTED);
          }
        });
  }

  /** How a task settled: its kind, then its attempt's outcome or {@value #DROPPED}. */
  private static String settled(String kind, Object outcome) {
    return kind + ":" + outcome;
  }

  /** The events the connector's listeners saw, in order. */
  private static final class Lifecycle implements ConnectorListener {

    private final List<String> events = new CopyOnWriteArrayList<>();

    @Override
    public void onStateChange(UUID sourceId, ConnectorState state) {
      events.add("state:" + state);
    }

    @Override
    public void onMessage(UUID sourceId, byte[] data) {
      // Inbound traffic is not a lifecycle event.
    }

    @Override
    public void onError(UUID sourceId, Throwable error) {
      events.add("error");
    }

    @Override
    public void onRestartRequested(UUID sourceId, Throwable reason) {
      events.add("restart");
    }

    List<String> events() {
      return List.copyOf(events);
    }

    boolean awaitEvents(int count) throws InterruptedException {
      var deadline = System.nanoTime() + AWAIT.toNanos();
      while (events.size() < count && System.nanoTime() < deadline) {
        Thread.sleep(POLL);
      }
      return events.size() >= count;
    }
  }

  /**
   * Hands the lanes the tasks a test queued, as the task table does: only those of the kinds a
   * claim names. Runs each, and records how each one settled.
   */
  private static final class QueuedTaskRuns implements RunConnectionTasks {

    private final Map<UUID, ConcurrentLinkedQueue<ClaimedConnectionTask>> due =
        new ConcurrentHashMap<>();
    private final Map<UUID, AtomicInteger> claims = new ConcurrentHashMap<>();
    private final Set<UUID> claimedFor = ConcurrentHashMap.newKeySet();
    private final BlockingQueue<String> settlements = new LinkedBlockingQueue<>();

    void queue(UUID sourceId, String kind) {
      due.computeIfAbsent(sourceId, _ -> new ConcurrentLinkedQueue<>())
          .add(new ClaimedConnectionTask(UUID.randomUUID(), sourceId, kind, "{}", 1));
    }

    /** The kinds of the connection's tasks no claim has taken. */
    List<String> waiting(UUID sourceId) {
      var queued = due.get(sourceId);
      return queued == null ? List.of() : queued.stream().map(ClaimedConnectionTask::kind).toList();
    }

    /** The integrations claims were made for. */
    Set<UUID> claimedFor() {
      return Set.copyOf(claimedFor);
    }

    int claims(UUID sourceId) {
      var count = claims.get(sourceId);
      return count == null ? 0 : count.get();
    }

    /** Whether the connection's lane claimed that many times in time. */
    boolean awaitClaims(UUID sourceId, int count) {
      var deadline = System.nanoTime() + AWAIT.toNanos();
      try {
        while (claims(sourceId) < count && System.nanoTime() < deadline) {
          Thread.sleep(POLL);
        }
      } catch (InterruptedException _) {
        Thread.currentThread().interrupt();
      }
      return claims(sourceId) >= count;
    }

    /** How the next task settled. */
    String nextSettled() throws InterruptedException {
      var next = settlements.poll(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
      assertThat(next).as("a settled task").isNotNull();
      return next;
    }

    @Override
    public Set<UUID> withDueTasks(Set<UUID> sourceIds) {
      return Set.of();
    }

    @Override
    public void handBackEarlierClaims() {
      // The queued tasks were never claimed under an earlier run.
    }

    @Override
    public List<ClaimedConnectionTask> claim(
        UUID sourceId, UUID integrationId, Set<String> kinds, int limit) {
      claimedFor.add(integrationId);
      var claimed = new ArrayList<ClaimedConnectionTask>();
      var queued = due.get(sourceId);
      if (queued != null) {
        var tasks = queued.iterator();
        while (tasks.hasNext() && claimed.size() < limit) {
          var task = tasks.next();
          if (kinds.contains(task.kind())) {
            tasks.remove();
            claimed.add(task);
          }
        }
      }
      claims.computeIfAbsent(sourceId, _ -> new AtomicInteger()).incrementAndGet();
      return claimed;
    }

    @Override
    public void carryOut(ClaimedConnectionTask task, TaskHandlerCalls calls) {
      settlements.add(settled(task.kind(), calls.attempt(ATTEMPT_LIMIT)));
    }

    @Override
    public void drop(ClaimedConnectionTask task, String reason) {
      settlements.add(settled(task.kind(), DROPPED));
    }
  }
}
