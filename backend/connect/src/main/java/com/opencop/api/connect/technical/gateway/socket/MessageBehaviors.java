// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import com.opencop.api.connect.ports.gateway.socket.connector.SocketConnector;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan;
import java.net.SocketTimeoutException;
import java.time.Clock;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.function.BiConsumer;
import java.util.function.Consumer;

/**
 * A session's message behaviors on its current plan: its on-connect messages, its recurring
 * messages and its receive-idle checks. A swap retires those of the old plan, letting sends in
 * flight finish, since interrupting them could close the socket; those of the new plan start once
 * the session is connected, and stop for good when it closes.
 */
final class MessageBehaviors implements SessionObserver {

  /** The runners executing one plan, held together so a swap replaces them as one. */
  private record Runners(
      OnConnectRunner onConnect,
      List<RecurringBehaviorRunner> recurring,
      ReceiveIdleHealthRunner health) {

    void start() {
      recurring.forEach(RecurringBehaviorRunner::start);
      health.start();
    }

    void cancel() {
      onConnect.cancel();
      recurring.forEach(RecurringBehaviorRunner::cancel);
      health.cancel();
    }

    void retire() {
      onConnect.cancel(false);
      recurring.forEach(runner -> runner.cancel(false));
      health.cancel(false);
    }
  }

  private final SocketConnector raw;
  private final UUID sourceId;
  private final ScheduledThreadPoolExecutor scheduler;
  private final ExecutorService behaviorExecutor;
  private final BiConsumer<String, Error> fatal;
  private final Consumer<SocketTimeoutException> idle;
  private final Clock clock;

  // Set under the session's lock; the socket's read loop reads it for every message.
  private volatile Runners current;

  /**
   * @param fatal closes the session when a behavior fails fatally
   * @param idle closes the session when no data arrived within the receive-idle window
   */
  MessageBehaviors(
      SocketConnector raw,
      UUID sourceId,
      ScheduledThreadPoolExecutor scheduler,
      ExecutorService behaviorExecutor,
      BiConsumer<String, Error> fatal,
      Consumer<SocketTimeoutException> idle,
      Clock clock) {
    this.raw = Objects.requireNonNull(raw, "raw");
    this.sourceId = Objects.requireNonNull(sourceId, "sourceId");
    this.scheduler = Objects.requireNonNull(scheduler, "scheduler");
    this.behaviorExecutor = Objects.requireNonNull(behaviorExecutor, "behaviorExecutor");
    this.fatal = Objects.requireNonNull(fatal, "fatal");
    this.idle = Objects.requireNonNull(idle, "idle");
    this.clock = Objects.requireNonNull(clock, "clock");
  }

  @Override
  public void planned(ConnectionBehaviorPlan plan) {
    var replaced = current;
    current = runners(plan);
    if (replaced != null) {
      replaced.retire();
    }
  }

  /**
   * Starts the plan's timed behaviors, and hands back the sending of its on-connect messages: on
   * the connecting thread, before the read loop starts, or in the background after a swap, whose
   * caller must not wait on the peer. A swap landing before the sending retires these runners, so
   * they send nothing, and announces its own.
   */
  @Override
  public Announcement connected() {
    var runners = current;
    runners.start();
    return swapped -> {
      if (swapped) {
        runners.onConnect().runInBackground();
      } else {
        runners.onConnect().run();
      }
    };
  }

  @Override
  public void closed() {
    current.cancel();
  }

  void recordReceiveActivity() {
    current.health().recordReceiveActivity();
  }

  private Runners runners(ConnectionBehaviorPlan plan) {
    Objects.requireNonNull(plan, "plan");
    var messageExecutor = new MessageActionExecutor(raw, sourceId, clock);
    var taskExecutor = new BehaviorTaskExecutor(behaviorExecutor, fatal);
    return new Runners(
        new OnConnectRunner(plan.onConnect(), behaviorExecutor, messageExecutor, fatal),
        plan.recurring().stream()
            .map(
                action ->
                    new RecurringBehaviorRunner(action, scheduler, taskExecutor, messageExecutor))
            .toList(),
        new ReceiveIdleHealthRunner(
            plan.idleMessage(),
            plan.reconnectAfterIdle(),
            scheduler,
            taskExecutor,
            messageExecutor,
            idle,
            clock));
  }
}
