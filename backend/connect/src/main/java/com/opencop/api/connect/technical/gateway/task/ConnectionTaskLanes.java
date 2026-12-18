// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.task;

import com.opencop.api.connect.business.model.task.ClaimedConnectionTask;
import com.opencop.api.connect.ports.usecase.task.RunConnectionTasks;
import com.opencop.api.connect.technical.gateway.resource.ConnectionResources;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan.TaskHandlerStep;
import com.opencop.core.sdk.technical.gateway.db.task.UnreadableTaskPayloadException;
import java.time.Duration;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;

/**
 * Runs the connection tasks of the connections running on this instance, each connection on its own
 * lane, apart from its read loop and its on-connect actions.
 *
 * <p>A lane claims only while its connection is connected, at most a few tasks at a time, within an
 * instance-wide cap. Claims run on this class's own thread, one at a time and outside any lock, so
 * a caller binding or waking a lane never waits on the database. A task claimed runs to its end
 * even when the connection drops, reconnects or changes its settings: only {@link #abandon} stops
 * it, handing it back with its attempt not counted. Each attempt runs through {@link
 * ConnectionTaskAttempts}, under its time limit.
 */
public final class ConnectionTaskLanes implements ConnectionTaskExecution, AutoCloseable {

  private static final Logger log = LoggerFactory.getLogger(ConnectionTaskLanes.class);

  /**
   * The logging context a task runs under, which Connect's log pattern shows, so what the task's
   * handler logs names its connection and its task.
   */
  static final String CONNECTION_LOG_KEY = "connection";

  static final String TASK_LOG_KEY = "task";

  /**
   * How long stopping waits for its claims to return and the tasks it interrupted to be handed
   * back.
   */
  private static final Duration CLOSE_TIMEOUT = Duration.ofSeconds(10);

  /**
   * What a connection's tasks run with while it is connected: its resources, which name the
   * integration it runs with, and the handlers its current plan enables, by kind. Only that
   * integration's tasks of those kinds are claimed. A new binding replaces it for the tasks claimed
   * after.
   */
  public record Binding(ConnectionResources resources, Map<String, TaskHandlerStep> handlers) {

    public Binding {
      Objects.requireNonNull(resources, "resources");
      handlers = Map.copyOf(Objects.requireNonNull(handlers, "handlers"));
    }
  }

  private final RunConnectionTasks tasks;
  private final int perConnection;
  private final ConnectionTaskAttempts attempts;
  private final Semaphore instancePermits;
  private final ConcurrentHashMap<UUID, Lane> lanes = new ConcurrentHashMap<>();
  private final Set<Run> runs = ConcurrentHashMap.newKeySet();
  private final ScheduledExecutorService claimer =
      Executors.newSingleThreadScheduledExecutor(
          Thread.ofPlatform().daemon().name("connection-task-claimer").factory());

  /**
   * @param perConnection how many tasks one connection runs at a time
   * @param perInstance how many tasks this instance runs at a time
   */
  public ConnectionTaskLanes(
      RunConnectionTasks tasks,
      int perConnection,
      int perInstance,
      ConnectionTaskAttempts attempts) {
    if (perConnection < 1 || perInstance < 1) {
      throw new IllegalArgumentException("perConnection and perInstance must be positive");
    }
    this.tasks = Objects.requireNonNull(tasks, "tasks");
    this.perConnection = perConnection;
    this.attempts = Objects.requireNonNull(attempts, "attempts");
    this.instancePermits = new Semaphore(perInstance);
  }

  /** A connection's binding to its lane while it is connected. */
  @FunctionalInterface
  public interface Registration extends AutoCloseable {

    /**
     * The connection dropped or closed: it claims no more until it binds again, and the tasks it
     * runs go on. A later binding is left alone, so a late close of an earlier session's
     * registration changes nothing.
     */
    @Override
    void close();
  }

  /**
   * The connection connected with this binding, or changed its plan while connected: the tasks it
   * claims from now on run with it, until the registration is closed or replaced by a later one.
   */
  public Registration bind(UUID sourceId, Binding binding) {
    var lane = lanes.computeIfAbsent(sourceId, Lane::new);
    lane.bind(binding);
    return () -> lane.unbind(binding);
  }

  /** Asks the connection's lane to claim, on the claimer thread; returns at once. */
  @Override
  public void wake(UUID sourceId) {
    var lane = lanes.get(sourceId);
    if (lane != null) {
      lane.requestClaim();
    }
  }

  /** Wakes the lanes of the connected connections that have tasks due: one query for them all. */
  public void sweep() {
    var bound =
        lanes.values().stream()
            .filter(Lane::isBound)
            .map(lane -> lane.sourceId)
            .collect(Collectors.toSet());
    if (!bound.isEmpty()) {
      tasks.withDueTasks(bound).forEach(this::wake);
    }
  }

  /**
   * Hands back the tasks an earlier run of this instance left claimed, before any claim of this
   * run: it is queued on the claimer thread, which claims one request at a time, so call it before
   * any connection binds. A failure leaves those tasks until their claims run out.
   */
  public void handBackEarlierClaims() {
    claimer.execute(
        () -> {
          try {
            tasks.handBackEarlierClaims();
          } catch (RuntimeException e) {
            log.warn(
                "Could not hand back the tasks an earlier run left claimed; they wait for their claims to run out:"
                    + " {}",
                e.getMessage(),
                e);
          }
        });
  }

  /**
   * Sweeps on a fixed delay from now on, so a task whose wake-up was lost, whose retry delay ended,
   * or whose claim ran out under an instance that stopped still runs. A sweep that fails, even with
   * an error such as running out of memory, is logged and the next one runs: one escaping would
   * cancel every sweep after it, unlogged.
   */
  @SuppressWarnings("java:S1181")
  public void sweepEvery(Duration interval) {
    claimer.scheduleWithFixedDelay(
        () -> {
          try {
            sweep();
          } catch (RuntimeException | Error e) {
            log.warn("Connection task sweep failed: {}", e.getMessage(), e);
          }
        },
        interval.toMillis(),
        interval.toMillis(),
        TimeUnit.MILLISECONDS);
  }

  /**
   * Stops the connection's running tasks for good, as the connection no longer runs here, and hands
   * them back with their attempts not counted, for whichever instance runs it next.
   */
  public void abandon(UUID sourceId) {
    var lane = lanes.remove(sourceId);
    if (lane != null) {
      lane.abandon();
    }
    attempts.forget(sourceId);
  }

  /**
   * Stops claiming, abandons every connection's tasks as this instance stops, and waits a while for
   * them to be handed back, so none is left claimed until its claim runs out. A claim already in
   * the database is waited for first: the tasks it returns are abandoned as they are taken in, and
   * handed back with the others.
   */
  @Override
  public void close() {
    var deadline = System.nanoTime() + CLOSE_TIMEOUT.toNanos();
    claimer.shutdownNow();
    List.copyOf(lanes.keySet()).forEach(this::abandon);
    try {
      if (!claimer.awaitTermination(remaining(deadline), TimeUnit.NANOSECONDS)) {
        log.warn(
            "A claim of connection tasks had not returned within {}; what it claims waits for its"
                + " claim to run out",
            CLOSE_TIMEOUT);
      }
      var ending = runs.stream().map(run -> run.ended).toArray(CompletableFuture[]::new);
      CompletableFuture.allOf(ending).get(remaining(deadline), TimeUnit.NANOSECONDS);
    } catch (TimeoutException _) {
      log.warn(
          "{} connection tasks were not handed back within {}; they wait for their claims to run out",
          runs.size(),
          CLOSE_TIMEOUT);
    } catch (ExecutionException e) {
      log.warn("A connection task ended abnormally while stopping: {}", e.getMessage(), e);
    } catch (InterruptedException _) {
      Thread.currentThread().interrupt();
    }
  }

  private static long remaining(long deadline) {
    return Math.max(0, deadline - System.nanoTime());
  }

  private static UUID integrationOf(Binding binding) {
    return binding.resources().integration().integrationId();
  }

  /** One connection's tasks. Guarded by itself; claimed on the claimer thread only. */
  private final class Lane {

    private final UUID sourceId;
    private final Set<Run> running = new HashSet<>();
    private final AtomicBoolean claimRequested = new AtomicBoolean();
    private Binding binding;
    private boolean abandoned;

    private Lane(UUID sourceId) {
      this.sourceId = sourceId;
    }

    /**
     * Binds the lane for the tasks claimed from now on. A connection that moved to another
     * integration has what still runs for the one it left stopped: its runs are abandoned, so their
     * leases end and they can no longer publish or send on the connection, and they are handed
     * back. Rebound for the same integration, as after a restart, they run on.
     */
    synchronized void bind(Binding replacement) {
      binding = replacement;
      var integrationId = integrationOf(replacement);
      running.stream().filter(run -> !run.runsFor(integrationId)).forEach(Run::abandon);
    }

    synchronized void unbind(Binding ended) {
      if (binding == ended) {
        binding = null;
      }
    }

    synchronized boolean isBound() {
      return binding != null && !abandoned;
    }

    synchronized void abandon() {
      abandoned = true;
      binding = null;
      running.forEach(Run::abandon);
    }

    /** Queues one claim; requests made before it runs are folded into it. */
    void requestClaim() {
      if (claimRequested.compareAndSet(false, true)) {
        try {
          claimer.execute(
              () -> {
                claimRequested.set(false);
                claim();
              });
        } catch (RejectedExecutionException _) {
          claimRequested.set(false);
        }
      }
    }

    /**
     * Claims as many due tasks as the connection and the instance have room for. A claim that
     * fails, even with an error, gives back the room it took and is logged: the executor running it
     * would keep the error to itself, and the room would be lost until the instance restarted.
     */
    @SuppressWarnings("java:S1181")
    private void claim() {
      Binding claimingWith;
      int permits;
      synchronized (this) {
        if (binding == null || abandoned) {
          return;
        }
        var room = perConnection - running.size();
        permits = room > 0 ? acquireInstancePermits(room) : 0;
        if (permits == 0) {
          return;
        }
        claimingWith = binding;
      }
      List<ClaimedConnectionTask> claimed;
      try {
        claimed =
            tasks.claim(
                sourceId, integrationOf(claimingWith), claimingWith.handlers().keySet(), permits);
      } catch (RuntimeException | Error e) {
        instancePermits.release(permits);
        log.warn("Could not claim the tasks of connection {}: {}", sourceId, e.getMessage(), e);
        return;
      }
      instancePermits.release(permits - claimed.size());
      synchronized (this) {
        // Bound meanwhile for the integration the connection moved to: bind found no run to stop.
        var movedAway =
            binding != null && !integrationOf(binding).equals(integrationOf(claimingWith));
        for (var task : claimed) {
          var run = new Run(this, task, claimingWith);
          running.add(run);
          runs.add(run);
          if (abandoned || movedAway) {
            // Stopped, or moved to another integration, while claiming: the run hands the task
            // straight back.
            run.abandon();
          }
          run.start();
        }
      }
    }

    private int acquireInstancePermits(int wanted) {
      var acquired = 0;
      while (acquired < wanted && instancePermits.tryAcquire()) {
        acquired++;
      }
      return acquired;
    }

    /** A run ended: its room goes to the next due task. */
    void finished(Run run) {
      synchronized (this) {
        running.remove(run);
      }
      runs.remove(run);
      instancePermits.release();
      requestClaim();
    }
  }

  /** One claimed task, from its attempt to its row being deleted, retried or handed back. */
  private final class Run {

    private final UUID integrationId;
    private final Lane lane;
    private final ClaimedConnectionTask task;
    // Null when the task's payload cannot be read as its kind's record: the task is dropped.
    private final ConnectionTaskAttempts.Calls<?, ?> calls;
    private final UnreadableTaskPayloadException unreadable;
    private final CompletableFuture<Void> ended = new CompletableFuture<>();

    /**
     * @param binding the binding the task was claimed with, which has a handler of its kind
     */
    private Run(Lane lane, ClaimedConnectionTask task, Binding binding) {
      this.lane = lane;
      this.task = task;
      this.integrationId = integrationOf(binding);
      ConnectionTaskAttempts.Calls<?, ?> prepared = null;
      UnreadableTaskPayloadException failure = null;
      try {
        prepared = attempts.forTask(task, binding.handlers().get(task.kind()), binding);
      } catch (UnreadableTaskPayloadException e) {
        failure = e;
      }
      this.calls = prepared;
      this.unreadable = failure;
    }

    /** Whether it runs for that integration, the one its task was claimed for. */
    boolean runsFor(UUID integrationId) {
      return this.integrationId.equals(integrationId);
    }

    void start() {
      Thread.ofVirtual().name("connection-task-" + task.id()).start(this::supervise);
    }

    /** Stops the attempt in progress; the run then hands the task back. */
    void abandon() {
      if (calls != null) {
        calls.abandon();
      }
    }

    private void supervise() {
      MDC.put(CONNECTION_LOG_KEY, task.sourceId().toString());
      MDC.put(TASK_LOG_KEY, task.id().toString());
      try {
        if (calls == null) {
          tasks.drop(task, unreadable.getMessage());
        } else {
          tasks.carryOut(task, calls);
        }
      } catch (RuntimeException e) {
        log.warn(
            "Connection task {} of kind {} on connection {} could not be finished: {}",
            task.id(),
            task.kind(),
            task.sourceId(),
            e.getMessage(),
            e);
      } finally {
        lane.finished(this);
        ended.complete(null);
        MDC.clear();
      }
    }
  }
}
