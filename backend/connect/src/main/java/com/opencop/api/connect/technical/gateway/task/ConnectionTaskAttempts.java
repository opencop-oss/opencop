// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.task;

import com.opencop.api.connect.business.model.task.ClaimedConnectionTask;
import com.opencop.api.connect.business.model.task.TaskAttemptOutcome;
import com.opencop.api.connect.ports.usecase.task.TaskHandlerCalls;
import com.opencop.api.connect.technical.gateway.capability.CapabilityFailures;
import com.opencop.api.connect.technical.gateway.capability.CapabilityInvocation;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.Returned;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.Stopped;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.Threw;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.TimedOut;
import com.opencop.api.connect.technical.gateway.resource.Lease;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan.TaskHandlerStep;
import com.opencop.core.sdk.ports.integration.connection.behavior.capability.ConnectionTaskHandler;
import com.opencop.core.sdk.technical.gateway.db.task.ConnectionTaskPayloads;
import com.opencop.core.sdk.technical.gateway.db.task.UnreadableTaskPayloadException;
import java.time.Duration;
import java.util.Objects;
import java.util.Optional;
import java.util.OptionalInt;
import java.util.UUID;
import java.util.concurrent.TimeoutException;
import java.util.function.Function;
import org.slf4j.LoggerFactory;

/**
 * Calls the handlers of claimed connection tasks, each call a {@link CapabilityInvocation} under
 * its time limit, with a context lent for that call alone: timed out or abandoned, a call is
 * stopped and given its grace as an on-connect action's attempt is. Its failures are logged as an
 * on-connect action's are; its successes are logged by the task runner, one per task.
 */
public final class ConnectionTaskAttempts {

  /** Tells a handler's give-ups apart from its attempts among its failures on a connection. */
  private static final String GIVE_UP = " give-up";

  private static final String ATTEMPT_CALLED = "connection task %s of kind %s, attempt %d";
  private static final String GIVE_UP_CALLED = "give-up of connection task %s of kind %s";

  private final ConnectionTaskPayloads payloads;
  private final CapabilityInvocation invocation;
  private final CapabilityFailures failures =
      new CapabilityFailures(LoggerFactory.getLogger(ConnectionTaskAttempts.class));

  /**
   * @param payloads reads a task's payload as its kind's record, as the host stored it
   * @param invocation invokes the handlers, as it invokes on-connect actions
   */
  public ConnectionTaskAttempts(ConnectionTaskPayloads payloads, CapabilityInvocation invocation) {
    this.payloads = Objects.requireNonNull(payloads, "payloads");
    this.invocation = Objects.requireNonNull(invocation, "invocation");
  }

  /**
   * The calls into the step's handler for one claimed task of the connection bound so.
   *
   * @throws UnreadableTaskPayloadException when the task's payload cannot be read as its kind's
   *     record
   */
  Calls<?, ?> forTask(
      ClaimedConnectionTask task, TaskHandlerStep step, ConnectionTaskLanes.Binding binding) {
    return calls(task, step.handler(), step.settings(), binding);
  }

  /** Forgets the failing handlers of a connection that stopped running here. */
  void forget(UUID sourceId) {
    failures.forget(sourceId);
  }

  private <S, P extends Record> Calls<S, P> calls(
      ClaimedConnectionTask task,
      ConnectionTaskHandler<S, P> handler,
      Object settings,
      ConnectionTaskLanes.Binding binding) {
    var payload = payloads.decode(task.encodedPayload(), handler.kind().payloadType());
    return new Calls<>(task, handler, settings, payload, binding);
  }

  /** The calls into one claimed task's handler, until they are {@link #abandon() abandoned}. */
  final class Calls<S, P extends Record> implements TaskHandlerCalls {

    private final ClaimedConnectionTask task;
    private final ConnectionTaskHandler<S, P> handler;
    private final S settings;
    private final P payload;
    private final ConnectionTaskLanes.Binding binding;
    private volatile boolean abandoned;
    private volatile Lease current;

    /** How the last attempt failed, which the give-up is told; none before an attempt failed. */
    private volatile Throwable lastFailure;

    /**
     * @param settings the settings the plan checked are of the handler's type
     */
    private Calls(
        ClaimedConnectionTask task,
        ConnectionTaskHandler<S, P> handler,
        Object settings,
        P payload,
        ConnectionTaskLanes.Binding binding) {
      this.task = task;
      this.handler = handler;
      this.settings = handler.settingsType().cast(settings);
      this.payload = payload;
      this.binding = binding;
    }

    /** Stops the call in progress: it, and any call after, ends abandoned. */
    void abandon() {
      abandoned = true;
      var running = current;
      if (running != null) {
        running.revoke();
      }
    }

    @Override
    public Optional<Duration> declaredTimeLimit() {
      return handler.timeLimit();
    }

    @Override
    public OptionalInt declaredMaxAttempts() {
      return handler.maxAttempts();
    }

    @Override
    public TaskAttemptOutcome attempt(Duration timeLimit) {
      return call(
          timeLimit,
          task.kind(),
          ATTEMPT_CALLED.formatted(task.id(), task.kind(), task.attempt()),
          context -> () -> handler.run(context, payload));
    }

    @Override
    public TaskAttemptOutcome giveUp(Duration timeLimit) {
      return call(
          timeLimit,
          task.kind() + GIVE_UP,
          GIVE_UP_CALLED.formatted(task.id(), task.kind()),
          context -> () -> handler.giveUp(context, payload, lastFailure()));
    }

    /**
     * A give-up follows a failed attempt, or a last attempt the instance running it stopped during,
     * which is told so.
     */
    private Throwable lastFailure() {
      var failure = lastFailure;
      return failure != null
          ? failure
          : new IllegalStateException(
              "The instance running the task's last attempt stopped before it ended");
    }

    /**
     * @param name tells this handler's failures apart on the connection
     * @param described the call as the log names it
     */
    private TaskAttemptOutcome call(
        Duration timeLimit,
        String name,
        String described,
        Function<LentTaskContext<S>, CapabilityInvocation.Body> body) {
      var context = new LentTaskContext<>(task, settings, binding);
      current = context.lease();
      // Abandoned before this call began: it never runs.
      if (abandoned) {
        context.lease().revoke();
      }
      try {
        var outcome = invocation.invoke(body.apply(context), timeLimit, context.lease());
        // Each task logs its own success; one failing before it, of its kind, is not its story.
        if (outcome instanceof Returned) {
          failures.clear(task.sourceId(), name);
        } else {
          failures.report(task.sourceId(), name, described, outcome);
        }
        switch (outcome) {
          case Threw(var cause) -> lastFailure = cause;
          case TimedOut(var limit, _) ->
              lastFailure =
                  new TimeoutException("The attempt did not end within its time limit of " + limit);
          case Returned _, Stopped _ -> {
            // Neither tells the give-up anything.
          }
        }
        return switch (outcome) {
          case Returned _ -> TaskAttemptOutcome.SUCCEEDED;
          case Threw _, TimedOut _ ->
              abandoned ? TaskAttemptOutcome.ABANDONED : TaskAttemptOutcome.FAILED;
          case Stopped _ -> TaskAttemptOutcome.ABANDONED;
        };
      } finally {
        current = null;
      }
    }
  }
}
