// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.behavior.capability;

import com.opencop.core.sdk.ports.integration.connection.behavior.ConnectionBehaviorContribution;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskContext;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.TaskKind;
import java.time.Duration;
import java.util.Optional;
import java.util.OptionalInt;

/**
 * Carries out the connection tasks of one kind, apart from the socket, on the Connect instance that
 * runs the connection.
 *
 * <p>The host claims a connection's tasks only while it is connected, and only those its
 * integration dispatched of a kind one of its enabled handlers runs: a task of another kind waits
 * until such a handler is enabled. A task whose payload cannot be read as its kind's record is
 * logged and deleted. The host runs a few tasks at a time per connection, away from its read loop
 * and its on-connect actions. A task already running goes on when the connection's settings or
 * records change, or the connection drops and reconnects: the handler reads what it needs when it
 * starts. Only the connection stopping for good on this instance interrupts it; the task is then
 * handed back, with the attempt not counted.
 *
 * <p>An attempt that throws, or outlives its time limit and is interrupted, is retried later, with
 * a growing delay, until the maximum attempt count is reached; {@link #giveUp} then runs, and the
 * task is deleted. A task claimed again after the instance running its last attempt stopped during
 * it is given up without another attempt, so one that brings its instance down runs out of attempts
 * too. An attempt that returns completes the task, which is deleted. A handler therefore makes each
 * attempt, and its give-up, safe to repeat: an earlier one may have got part of the way, and one
 * whose instance is lost before the task is deleted runs again.
 *
 * @param <S> the effective settings type of the contribution's connection schema
 * @param <P> the payload record of the kind it runs
 */
public interface ConnectionTaskHandler<S, P extends Record>
    extends ConnectionBehaviorContribution<S> {

  /** The kind of task this handler runs: unique within its schema. */
  TaskKind<P> kind();

  /** Named after the kind it runs. */
  @Override
  default String name() {
    return kind().name();
  }

  /** Carries out one attempt at the task. */
  @SuppressWarnings("java:S112") // Handlers reach upstream systems with their own clients.
  void run(ConnectionTaskContext<S> context, P payload) throws Exception;

  /**
   * Runs after the task's last attempt failed, or after the instance running it stopped during it,
   * before the task is deleted, so the handler can tell whoever waits on the work that it will not
   * be done, and why. A failure here is logged.
   *
   * @param lastFailure how the last attempt failed: what it threw, a {@code TimeoutException} when
   *     it outlived its time limit, or an {@code IllegalStateException} when the instance running
   *     it stopped during it
   */
  @SuppressWarnings("java:S112") // Handlers reach upstream systems with their own clients.
  default void giveUp(ConnectionTaskContext<S> context, P payload, Throwable lastFailure)
      throws Exception {}

  /**
   * How long one attempt may run, when the handler needs less than the host's task time limit. A
   * longer one is capped at the host's limit, with a warning when the host starts.
   */
  default Optional<Duration> timeLimit() {
    return Optional.empty();
  }

  /**
   * How many attempts the task gets, when the handler needs fewer than the host's maximum. A larger
   * count is capped at the host's maximum.
   */
  default OptionalInt maxAttempts() {
    return OptionalInt.empty();
  }
}
