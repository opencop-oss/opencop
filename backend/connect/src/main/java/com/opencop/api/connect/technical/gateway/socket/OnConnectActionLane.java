// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import com.opencop.api.connect.business.connector.ExtensionRecord;
import com.opencop.api.connect.technical.gateway.capability.CapabilityFailures;
import com.opencop.api.connect.technical.gateway.capability.CapabilityInvocation;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan.OnConnectActionStep;
import com.opencop.core.sdk.ports.integration.connection.behavior.capability.OnConnectAction;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.function.Function;

/**
 * Runs one connection's on-connect actions, one at a time in plan order, apart from its socket:
 * they never hold its read loop or delay its messages.
 *
 * <p>A later run supersedes an earlier one: the earlier run's action is stopped, so it no longer
 * acts on what is no longer current, the run attempts no other action, and the later run starts
 * once that action has stopped, or its grace to stop has passed. So two runs do not act upstream at
 * once while their actions heed their interruption, and the last one acts on the latest settings
 * and records; a reconnect starts a new lane, which does not wait for the old one. Each attempt is
 * a {@link CapabilityInvocation} under its action's time limit, so it is stopped, timed out and
 * reported as a connection task's attempt is. A failure or a timeout never closes the connection,
 * and the action runs again on the next trigger.
 */
final class OnConnectActionLane implements SessionObserver {

  private static final String CALLED = "on-connect action ";

  private final UUID sourceId;
  private final OnConnectActionHost host;
  private final ExecutorService executor;
  private final CapabilityInvocation invocation;
  private final Function<OnConnectAction<?>, Duration> timeLimit;
  private final CapabilityFailures failures;

  private List<ExtensionRecord> records;
  private List<OnConnectActionStep> actions = List.of();
  private Run current;
  private boolean ended;

  /**
   * @param records the connection's extension records when its connector is created
   * @param failures the actions failing for every connection, which outlive this lane
   */
  OnConnectActionLane(
      UUID sourceId,
      OnConnectActionHost host,
      ExecutorService executor,
      CapabilityInvocation invocation,
      Function<OnConnectAction<?>, Duration> timeLimit,
      List<ExtensionRecord> records,
      CapabilityFailures failures) {
    this.sourceId = Objects.requireNonNull(sourceId, "sourceId");
    this.host = Objects.requireNonNull(host, "host");
    this.executor = Objects.requireNonNull(executor, "executor");
    this.invocation = Objects.requireNonNull(invocation, "invocation");
    this.timeLimit = Objects.requireNonNull(timeLimit, "timeLimit");
    this.records = List.copyOf(records);
    this.failures = Objects.requireNonNull(failures, "failures");
  }

  /**
   * Takes the connection's current extension records, which later runs act on.
   *
   * @return whether they differ from the ones taken before
   */
  synchronized boolean follow(List<ExtensionRecord> records) {
    var followed = List.copyOf(records);
    if (followed.equals(this.records)) {
      return false;
    }
    this.records = followed;
    return true;
  }

  /** The actions of the session's plan, which its next run runs. */
  @Override
  public synchronized void planned(ConnectionBehaviorPlan plan) {
    actions = plan.onConnectActions();
  }

  /** The session connected, or swapped its plan while connected: the actions run. */
  @Override
  public Announcement connected() {
    run();
    return Announcement.NONE;
  }

  /**
   * Starts the actions in the background on the records taken, superseding the run in progress, if
   * any.
   */
  synchronized void run() {
    if (ended) {
      return;
    }
    var previous = current;
    if (previous != null) {
      previous.stop();
    }
    // A plan without actions has nothing to run; the stopped run stays the one a later run awaits.
    if (actions.isEmpty()) {
      return;
    }
    current = new Run(previous, actions, records);
    executor.execute(current::runActions);
  }

  /** The session closed: the run in progress stops for good, stopping its action. */
  @Override
  public synchronized void closed() {
    ended = true;
    if (current != null) {
      current.stop();
    }
  }

  private final class Run {

    private Run previous;
    private final List<OnConnectActionStep> actions;
    private final List<ExtensionRecord> records;
    private final CountDownLatch finished = new CountDownLatch(1);
    private Thread thread;
    private boolean stopped;

    private Run(Run previous, List<OnConnectActionStep> actions, List<ExtensionRecord> records) {
      this.previous = previous;
      this.actions = actions;
      this.records = records;
    }

    /**
     * Stops this run, interrupting the thread its action's call waits on, and the earlier run it
     * may still be waiting for: what either was started on is no longer current.
     */
    private void stop() {
      Run waitingFor;
      synchronized (this) {
        stopped = true;
        if (thread != null) {
          thread.interrupt();
        }
        waitingFor = previous;
      }
      if (waitingFor != null) {
        waitingFor.stop();
      }
    }

    /** Records the thread a later stop interrupts. */
    private synchronized void begin() {
      thread = Thread.currentThread();
    }

    /**
     * Whether the run may go on to its next action: neither stopped, nor interrupted as when
     * Connect shuts down.
     */
    private synchronized boolean proceeds() {
      return !stopped && !Thread.currentThread().isInterrupted();
    }

    private void runActions() {
      try {
        begin();
        // Even a run superseded before it began waits here: a later run awaits only this one, so
        // finishing early would let it act while an earlier action is still in flight.
        awaitPrevious();
        for (var action : actions) {
          if (!proceeds()) {
            return;
          }
          attempt(action);
        }
      } catch (InterruptedException _) {
        Thread.currentThread().interrupt();
      } finally {
        finished.countDown();
      }
    }

    /** Waits for the earlier run to stop, then lets go of it so finished runs never pile up. */
    private void awaitPrevious() throws InterruptedException {
      Run waitingFor;
      synchronized (this) {
        waitingFor = previous;
      }
      if (waitingFor == null) {
        return;
      }
      waitingFor.finished.await();
      synchronized (this) {
        previous = null;
      }
    }

    private void attempt(OnConnectActionStep step) {
      var outcome = call(step.action(), step.settings());
      failures.report(sourceId, step.name(), CALLED + step.name(), outcome);
    }

    /**
     * Calls the action with a context of the settings the plan checked are of its type, and of the
     * records the run was started on.
     */
    private <S> InvocationOutcome call(OnConnectAction<S> action, Object settings) {
      var context =
          host.context(action.settingsType().cast(settings), records, action.recordsRead());
      return invocation.invoke(() -> action.act(context), timeLimit.apply(action), context.lease());
    }
  }
}
