// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.task;

import static com.opencop.api.connect.technical.gateway.resource.ConnectionResourceTestSupport.noResources;
import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.atLeast;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.opencop.api.connect.business.model.task.ClaimedConnectionTask;
import com.opencop.api.connect.business.model.task.TaskAttemptOutcome;
import com.opencop.api.connect.ports.usecase.task.RunConnectionTasks;
import com.opencop.api.connect.ports.usecase.task.TaskHandlerCalls;
import com.opencop.api.connect.technical.gateway.capability.CapabilityTestSupport;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan.TaskHandlerStep;
import com.opencop.core.sdk.business.model.integration.connection.settings.NoConnectionSettings;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.connection.spec.security.NoSecurity;
import com.opencop.core.sdk.model.connection.spec.transport.TcpConfig;
import com.opencop.core.sdk.technical.gateway.db.task.ConnectionTaskPayloads;
import com.opencop.core.sdk.testing.integration.connection.behavior.TestConnectionSchema;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import tools.jackson.databind.ObjectMapper;

class ConnectionTaskLanesTest {

  private static final Duration AWAIT = Duration.ofSeconds(5);
  private static final Duration QUIET = Duration.ofMillis(300);
  private static final Duration SWEEP_INTERVAL = Duration.ofMillis(50);
  private static final int PER_CONNECTION = 2;
  private static final int PER_INSTANCE = 16;
  private static final String KIND = "fetch-file";
  private static final TestConnectionSchema SCHEMA =
      new TestConnectionSchema(UUID.randomUUID(), 1, "Test", "A test integration");
  private static final ConnectionSpec SETUP =
      new ConnectionSpec(
          new TcpConfig("127.0.0.1", 8087, 3000, 1000, true, null, new NoSecurity()));
  private static final ConnectionTaskLanes.Binding BINDING =
      new ConnectionTaskLanes.Binding(
          noResources().forConnection(UUID.randomUUID(), SCHEMA.reference(), SETUP), Map.of());

  private static final ConnectionTaskLanes.Binding LATER_BINDING =
      new ConnectionTaskLanes.Binding(
          noResources().forConnection(UUID.randomUUID(), SCHEMA.reference(), SETUP), Map.of());

  private static final StubTaskHandler HANDLER = new StubTaskHandler(SCHEMA, KIND, (_, _) -> {});

  /** A binding whose handler runs the tasks of {@link #KIND}. */
  private static final ConnectionTaskLanes.Binding HANDLING =
      new ConnectionTaskLanes.Binding(
          noResources().forConnection(UUID.randomUUID(), SCHEMA.reference(), SETUP),
          Map.of(
              KIND, new TaskHandlerStep(HANDLER.name(), HANDLER, NoConnectionSettings.INSTANCE)));

  /** The connection bound for another integration, as after it moved to that one. */
  private static final ConnectionTaskLanes.Binding OTHER_INTEGRATION =
      new ConnectionTaskLanes.Binding(
          noResources()
              .forConnection(
                  UUID.randomUUID(),
                  new TestConnectionSchema(UUID.randomUUID(), 1, "Other", "Another integration")
                      .reference(),
                  SETUP),
          Map.of());

  /** The connection bound again for the same integration, as after a restart. */
  private static final ConnectionTaskLanes.Binding HANDLING_AGAIN =
      new ConnectionTaskLanes.Binding(
          noResources().forConnection(UUID.randomUUID(), SCHEMA.reference(), SETUP),
          Map.of(
              KIND, new TaskHandlerStep(HANDLER.name(), HANDLER, NoConnectionSettings.INSTANCE)));

  private final RunConnectionTasks tasks = mock(RunConnectionTasks.class);
  private final List<ConnectionTaskLanes> opened = new CopyOnWriteArrayList<>();
  private final ConnectionTaskLanes lanes = lanesWithRoomFor(PER_INSTANCE);

  /** The tasks the test holds running, by id, each until the test ends it. */
  private final Map<UUID, CountDownLatch> ends = new ConcurrentHashMap<>();

  /** Carrying out a held task runs until the test ends it, for a few seconds at most. */
  @BeforeEach
  void holdTheTasksCarriedOut() {
    doAnswer(
            invocation -> {
              ClaimedConnectionTask task = invocation.getArgument(0);
              ends.get(task.id()).await(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
              return null;
            })
        .when(tasks)
        .carryOut(any(), any());
  }

  @AfterEach
  void stopTheLanes() {
    ends.values().forEach(CountDownLatch::countDown);
    opened.forEach(ConnectionTaskLanes::close);
  }

  @Test
  void bindingAConnectionNeverWaitsOnAClaimInTheDatabase() throws Exception {
    var sourceId = UUID.randomUUID();
    var claiming = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    when(tasks.claim(eq(sourceId), any(), any(), anyInt()))
        .thenAnswer(
            _ -> {
              claiming.countDown();
              release.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
              return List.of();
            });
    lanes.bind(sourceId, BINDING);
    lanes.wake(sourceId);
    assertThat(claiming.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    try {
      assertTimeoutPreemptively(Duration.ofSeconds(1), () -> lanes.bind(sourceId, BINDING));
    } finally {
      release.countDown();
    }
  }

  @Test
  void aSweepClaimsOnlyForTheConnectionsWithTasksDue() {
    var due = UUID.randomUUID();
    var idle = UUID.randomUUID();
    lanes.bind(due, BINDING);
    lanes.bind(idle, BINDING);
    when(tasks.withDueTasks(Set.of(due, idle))).thenReturn(Set.of(due));
    when(tasks.claim(eq(due), any(), any(), anyInt())).thenReturn(List.of());

    lanes.sweep();

    verify(tasks, timeout(AWAIT.toMillis())).claim(eq(due), any(), any(), anyInt());
    verify(tasks, never()).claim(eq(idle), any(), any(), anyInt());
  }

  /** Another integration's tasks, and tasks of a kind none of its handlers run, wait. */
  @Test
  void aLaneClaimsOnlyItsIntegrationsTasksOfTheKindsItsHandlersRun() {
    var sourceId = UUID.randomUUID();
    lanes.bind(sourceId, HANDLING);
    when(tasks.claim(any(), any(), any(), anyInt())).thenReturn(List.of());

    lanes.wake(sourceId);

    verify(tasks, timeout(AWAIT.toMillis()))
        .claim(sourceId, SCHEMA.integrationId(), Set.of(KIND), PER_CONNECTION);
  }

  @Test
  void closingARegistrationStopsClaimsForTheConnection() {
    var sourceId = UUID.randomUUID();
    var registration = lanes.bind(sourceId, BINDING);

    registration.close();
    lanes.wake(sourceId);

    verify(tasks, after(QUIET.toMillis()).never()).claim(eq(sourceId), any(), any(), anyInt());
  }

  /** A late close of an earlier session's registration leaves the later binding claiming. */
  @Test
  void closingAReplacedRegistrationLeavesTheLaterBindingClaiming() {
    var sourceId = UUID.randomUUID();
    var replaced = lanes.bind(sourceId, BINDING);
    lanes.bind(sourceId, LATER_BINDING);
    when(tasks.claim(any(), any(), any(), anyInt())).thenReturn(List.of());

    replaced.close();
    lanes.wake(sourceId);

    verify(tasks, timeout(AWAIT.toMillis())).claim(eq(sourceId), any(), any(), anyInt());
  }

  /**
   * The instance has room for one lane's tasks only: a failed claim that kept the room it took
   * would leave the instance claiming nothing more until it restarted.
   */
  @Test
  void aClaimThatFailsGivesBackTheRoomItTookSoTheNextClaimsInFull() {
    var roomForOneLane = lanesWithRoomFor(PER_CONNECTION);
    var sourceId = UUID.randomUUID();
    roomForOneLane.bind(sourceId, BINDING);
    when(tasks.claim(eq(sourceId), any(), any(), anyInt()))
        .thenThrow(new IllegalStateException("database unavailable"))
        .thenReturn(List.of());
    roomForOneLane.wake(sourceId);
    verify(tasks, timeout(AWAIT.toMillis())).claim(eq(sourceId), any(), any(), eq(PER_CONNECTION));

    roomForOneLane.wake(sourceId);

    verify(tasks, timeout(AWAIT.toMillis()).times(2))
        .claim(eq(sourceId), any(), any(), eq(PER_CONNECTION));
  }

  /** The executor keeps an error to itself: the room it took would be lost, unlogged. */
  @Test
  void aClaimThatFailsWithAnErrorGivesBackTheRoomItTook() {
    var roomForOneLane = lanesWithRoomFor(PER_CONNECTION);
    var sourceId = UUID.randomUUID();
    roomForOneLane.bind(sourceId, BINDING);
    when(tasks.claim(eq(sourceId), any(), any(), anyInt()))
        .thenThrow(new OutOfMemoryError("Java heap space"))
        .thenReturn(List.of());
    roomForOneLane.wake(sourceId);
    verify(tasks, timeout(AWAIT.toMillis())).claim(eq(sourceId), any(), any(), eq(PER_CONNECTION));

    roomForOneLane.wake(sourceId);

    verify(tasks, timeout(AWAIT.toMillis()).times(2))
        .claim(eq(sourceId), any(), any(), eq(PER_CONNECTION));
  }

  /** An error escaping would cancel every later sweep, as a failure would. */
  @Test
  void aSweepThatFailsWithAnErrorLeavesTheLaterSweepsWakingTheLanes() {
    var sourceId = UUID.randomUUID();
    lanes.bind(sourceId, BINDING);
    when(tasks.withDueTasks(Set.of(sourceId)))
        .thenThrow(new OutOfMemoryError("Java heap space"))
        .thenReturn(Set.of(sourceId));
    when(tasks.claim(eq(sourceId), any(), any(), anyInt())).thenReturn(List.of());

    lanes.sweepEvery(SWEEP_INTERVAL);

    verify(tasks, timeout(AWAIT.toMillis())).claim(eq(sourceId), any(), any(), anyInt());
    verify(tasks, atLeast(2)).withDueTasks(Set.of(sourceId));
  }

  /** Left to escape, the failure would cancel every later sweep. */
  @Test
  void aSweepThatFailsLeavesTheLaterSweepsWakingTheLanes() {
    var sourceId = UUID.randomUUID();
    lanes.bind(sourceId, BINDING);
    when(tasks.withDueTasks(Set.of(sourceId)))
        .thenThrow(new IllegalStateException("database unavailable"))
        .thenReturn(Set.of(sourceId));
    when(tasks.claim(eq(sourceId), any(), any(), anyInt())).thenReturn(List.of());

    lanes.sweepEvery(SWEEP_INTERVAL);

    verify(tasks, timeout(AWAIT.toMillis())).claim(eq(sourceId), any(), any(), anyInt());
    verify(tasks, atLeast(2)).withDueTasks(Set.of(sourceId));
  }

  /**
   * A connection moved to another integration: what still runs for the one it left can no longer
   * act on the connection, and is handed back.
   */
  @Test
  void aTaskStillRunningWhenItsConnectionMovesToAnotherIntegrationIsAbandoned() {
    var calls = callsOfARunningTask();

    lanes.bind(calls.sourceId(), OTHER_INTEGRATION);

    assertThat(calls.calls().attempt(Duration.ofSeconds(5)))
        .isEqualTo(TaskAttemptOutcome.ABANDONED);
  }

  /**
   * Claimed while the connection moved to another integration, and back once it was bound for that
   * one: no run of it was there for the binding to stop, so it is stopped as it is taken in.
   */
  @Test
  void aTaskWhoseClaimReturnsAfterItsConnectionMovedToAnotherIntegrationIsAbandoned()
      throws Exception {
    var calls = callsOfATaskClaimedWhileBound(OTHER_INTEGRATION);

    assertThat(calls.calls().attempt(Duration.ofSeconds(5)))
        .isEqualTo(TaskAttemptOutcome.ABANDONED);
  }

  @Test
  void aTaskWhoseClaimReturnsAfterItsConnectionRestartedForTheSameIntegrationRuns()
      throws Exception {
    var calls = callsOfATaskClaimedWhileBound(HANDLING_AGAIN);

    assertThat(calls.calls().attempt(Duration.ofSeconds(5)))
        .isEqualTo(TaskAttemptOutcome.SUCCEEDED);
  }

  /**
   * Stopping while a claim is in the database: the tasks it returns are handed back before stopping
   * ends, rather than left claimed until their claims run out.
   */
  @Test
  void stoppingWaitsForAClaimInTheDatabaseAndHandsBackWhatItReturns() throws Exception {
    var sourceId = UUID.randomUUID();
    var task = heldTask(sourceId);
    var outcome = new AtomicReference<TaskAttemptOutcome>();
    doAnswer(
            invocation -> {
              TaskHandlerCalls calls = invocation.getArgument(1);
              outcome.set(calls.attempt(Duration.ofSeconds(5)));
              return null;
            })
        .when(tasks)
        .carryOut(eq(task), any());
    var claiming = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    when(tasks.claim(eq(sourceId), any(), any(), anyInt()))
        .thenAnswer(
            _ -> {
              claiming.countDown();
              awaitIgnoringInterrupts(release);
              return List.of(task);
            });
    lanes.bind(sourceId, HANDLING);
    lanes.wake(sourceId);
    assertThat(claiming.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    var stopping = CompletableFuture.runAsync(lanes::close);
    Thread.sleep(QUIET.toMillis());
    assertThat(stopping).isNotDone();
    release.countDown();
    stopping.get(AWAIT.toMillis(), TimeUnit.MILLISECONDS);

    assertThat(outcome.get()).isEqualTo(TaskAttemptOutcome.ABANDONED);
  }

  /** A restart binds the connection again for the same integration: its tasks run on. */
  @Test
  void aTaskStillRunningWhenItsConnectionRestartsForTheSameIntegrationRunsOn() {
    var calls = callsOfARunningTask();

    lanes.bind(calls.sourceId(), HANDLING_AGAIN);

    assertThat(calls.calls().attempt(Duration.ofSeconds(5)))
        .isEqualTo(TaskAttemptOutcome.SUCCEEDED);
  }

  /** Whatever a task's handler logs names the connection and the task it runs for. */
  @Test
  void aTaskRunsUnderALoggingContextNamingItsConnectionAndItself() {
    var sourceId = UUID.randomUUID();
    var task = heldTask(sourceId);
    var context = new CopyOnWriteArrayList<String>();
    doAnswer(
            invocation -> {
              context.add(MDC.get(ConnectionTaskLanes.CONNECTION_LOG_KEY));
              context.add(MDC.get(ConnectionTaskLanes.TASK_LOG_KEY));
              return null;
            })
        .when(tasks)
        .carryOut(eq(task), any());
    lanes.bind(sourceId, HANDLING);
    when(tasks.claim(eq(sourceId), any(), any(), anyInt()))
        .thenReturn(List.of(task))
        .thenReturn(List.of());

    lanes.wake(sourceId);

    verify(tasks, timeout(AWAIT.toMillis())).carryOut(eq(task), any());
    assertThat(context).containsExactly(sourceId.toString(), task.id().toString());
  }

  @Test
  void aLaneRunningAsManyTasksAsItMayClaimsAgainOnlyOnceOneEnds() {
    var sourceId = UUID.randomUUID();
    var first = heldTask(sourceId);
    var second = heldTask(sourceId);
    lanes.bind(sourceId, HANDLING);
    when(tasks.claim(eq(sourceId), any(), any(), anyInt()))
        .thenReturn(List.of(first, second))
        .thenReturn(List.of());
    lanes.wake(sourceId);
    verify(tasks, timeout(AWAIT.toMillis())).carryOut(eq(first), any());
    verify(tasks, timeout(AWAIT.toMillis())).carryOut(eq(second), any());

    lanes.wake(sourceId);
    verify(tasks, after(QUIET.toMillis()).times(1)).claim(eq(sourceId), any(), any(), anyInt());
    end(first);

    verify(tasks, timeout(AWAIT.toMillis())).claim(eq(sourceId), any(), any(), eq(1));
  }

  /**
   * A run that ends wakes only its own lane, so a lane the instance had no room for waits for the
   * next sweep.
   */
  @Test
  void aLaneTheInstanceHadNoRoomForRunsItsTaskAtTheSweepAfterTheRoomFrees() {
    var roomForOneTask = lanesWithRoomFor(1);
    var first = UUID.randomUUID();
    var second = UUID.randomUUID();
    var firstTask = heldTask(first);
    var secondTask = heldTask(second);
    roomForOneTask.bind(first, HANDLING);
    roomForOneTask.bind(second, HANDLING);
    when(tasks.claim(eq(first), any(), any(), anyInt()))
        .thenReturn(List.of(firstTask))
        .thenReturn(List.of());
    when(tasks.claim(eq(second), any(), any(), anyInt()))
        .thenReturn(List.of(secondTask))
        .thenReturn(List.of());
    when(tasks.withDueTasks(Set.of(first, second))).thenReturn(Set.of(second));
    roomForOneTask.wake(first);
    verify(tasks, timeout(AWAIT.toMillis())).carryOut(eq(firstTask), any());

    roomForOneTask.wake(second);
    verify(tasks, after(QUIET.toMillis()).never()).claim(eq(second), any(), any(), anyInt());

    end(firstTask);
    // The first lane claims again with the room its run freed, and finds nothing due.
    verify(tasks, timeout(AWAIT.toMillis()).times(2)).claim(eq(first), any(), any(), anyInt());
    verify(tasks, never()).claim(eq(second), any(), any(), anyInt());

    roomForOneTask.sweep();

    verify(tasks, timeout(AWAIT.toMillis())).carryOut(eq(secondTask), any());
  }

  /** Lanes with room for this many tasks across the instance, closed after the test. */
  private ConnectionTaskLanes lanesWithRoomFor(int perInstance) {
    var opening =
        new ConnectionTaskLanes(
            tasks,
            PER_CONNECTION,
            perInstance,
            new ConnectionTaskAttempts(
                new ConnectionTaskPayloads(new ObjectMapper()),
                CapabilityTestSupport.invocation()));
    opened.add(opening);
    return opening;
  }

  private record RunningCalls(UUID sourceId, TaskHandlerCalls calls) {}

  /** The calls a task of a connection bound to handle it is carried out with, while it runs. */
  private RunningCalls callsOfARunningTask() {
    var sourceId = UUID.randomUUID();
    var task = heldTask(sourceId);
    var calls = new AtomicReference<TaskHandlerCalls>();
    doAnswer(
            invocation -> {
              calls.set(invocation.getArgument(1));
              ends.get(task.id()).await(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
              return null;
            })
        .when(tasks)
        .carryOut(eq(task), any());
    lanes.bind(sourceId, HANDLING);
    when(tasks.claim(eq(sourceId), any(), any(), anyInt()))
        .thenReturn(List.of(task))
        .thenReturn(List.of());
    lanes.wake(sourceId);
    verify(tasks, timeout(AWAIT.toMillis())).carryOut(eq(task), any());
    return new RunningCalls(sourceId, calls.get());
  }

  /**
   * The calls a task is carried out with, claimed by a connection bound to handle it, and back from
   * the database only once the connection is bound that way instead.
   */
  private RunningCalls callsOfATaskClaimedWhileBound(ConnectionTaskLanes.Binding rebound)
      throws InterruptedException {
    var sourceId = UUID.randomUUID();
    var task = heldTask(sourceId);
    var calls = new AtomicReference<TaskHandlerCalls>();
    doAnswer(
            invocation -> {
              calls.set(invocation.getArgument(1));
              ends.get(task.id()).await(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
              return null;
            })
        .when(tasks)
        .carryOut(eq(task), any());
    var claiming = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    when(tasks.claim(eq(sourceId), any(), any(), anyInt()))
        .thenAnswer(
            _ -> {
              claiming.countDown();
              release.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
              return List.of(task);
            })
        .thenReturn(List.of());
    lanes.bind(sourceId, HANDLING);
    lanes.wake(sourceId);
    assertThat(claiming.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    lanes.bind(sourceId, rebound);
    release.countDown();

    verify(tasks, timeout(AWAIT.toMillis())).carryOut(eq(task), any());
    return new RunningCalls(sourceId, calls.get());
  }

  /** Waits as a database call does, which stopping's interrupt does not cut short. */
  private static void awaitIgnoringInterrupts(CountDownLatch latch) {
    var interrupted = false;
    var deadline = System.nanoTime() + AWAIT.toNanos();
    while (latch.getCount() > 0 && System.nanoTime() < deadline) {
      try {
        latch.await(deadline - System.nanoTime(), TimeUnit.NANOSECONDS);
      } catch (InterruptedException _) {
        interrupted = true;
      }
    }
    if (interrupted) {
      Thread.currentThread().interrupt();
    }
  }

  /** A task of the connection that, carried out, runs until the test ends it. */
  private ClaimedConnectionTask heldTask(UUID sourceId) {
    var task = new ClaimedConnectionTask(UUID.randomUUID(), sourceId, KIND, "{}", 1);
    ends.put(task.id(), new CountDownLatch(1));
    return task;
  }

  private void end(ClaimedConnectionTask task) {
    ends.get(task.id()).countDown();
  }
}
