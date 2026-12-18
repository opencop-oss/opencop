// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.usecase.task;

import com.opencop.api.connect.business.model.task.ClaimedConnectionTask;
import com.opencop.api.connect.business.model.task.TaskAttemptOutcome;
import com.opencop.api.connect.business.policy.CapabilityTimeLimitPolicy;
import com.opencop.api.connect.business.policy.ConnectionTaskAttemptPolicy;
import com.opencop.api.connect.ports.gateway.task.ConnectionTaskQueue;
import com.opencop.api.connect.ports.usecase.task.RunConnectionTasks;
import com.opencop.api.connect.ports.usecase.task.TaskHandlerCalls;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Carries a claimed connection task through its attempts: the handler's limits within this
 * instance's, a retry after each failure until the last attempt, then one give-up, and every claim
 * settled under this instance's name.
 */
public final class RunConnectionTasksUsecase implements RunConnectionTasks {

  private static final Logger log = LoggerFactory.getLogger(RunConnectionTasksUsecase.class);

  private final ConnectionTaskQueue queue;
  private final String instanceId;
  private final Duration timeLimit;
  private final int maxAttempts;
  private final Duration backoffBase;
  private final Duration backoffMax;
  private final Duration claimFor;

  /**
   * @param timeLimit the longest one attempt may run
   * @param maxAttempts the most attempts one task gets
   * @param backoffBase how long a task waits after its first failed attempt
   * @param backoffMax the longest a task waits between attempts
   * @param claimMargin how long a claim outlasts a last attempt and its give-up, so a task an
   *     instance still runs is never taken over
   */
  public RunConnectionTasksUsecase(
      ConnectionTaskQueue queue,
      String instanceId,
      Duration timeLimit,
      int maxAttempts,
      Duration backoffBase,
      Duration backoffMax,
      Duration claimMargin) {
    this.queue = Objects.requireNonNull(queue, "queue");
    this.instanceId = Objects.requireNonNull(instanceId, "instanceId");
    this.timeLimit = Objects.requireNonNull(timeLimit, "timeLimit");
    this.maxAttempts = maxAttempts;
    this.backoffBase = Objects.requireNonNull(backoffBase, "backoffBase");
    this.backoffMax = Objects.requireNonNull(backoffMax, "backoffMax");
    // A last attempt and its give-up run under one claim.
    this.claimFor = timeLimit.multipliedBy(2).plus(claimMargin);
  }

  @Override
  public Set<UUID> withDueTasks(Set<UUID> sourceIds) {
    return queue.withDueTasks(sourceIds);
  }

  @Override
  public List<ClaimedConnectionTask> claim(
      UUID sourceId, UUID integrationId, Set<String> kinds, int limit) {
    return queue.claim(sourceId, integrationId, kinds, instanceId, limit, claimFor);
  }

  @Override
  public void carryOut(ClaimedConnectionTask task, TaskHandlerCalls calls) {
    var attempts =
        ConnectionTaskAttemptPolicy.maxAttempts(calls.declaredMaxAttempts(), maxAttempts);
    // A task's standard time limit is the host's maximum: a handler may only ask for less.
    var limit =
        CapabilityTimeLimitPolicy.timeLimit(calls.declaredTimeLimit(), timeLimit, timeLimit);
    if (isPastLastAttempt(task, attempts)) {
      log.warn(
          "Connection {} claimed connection task {} of kind {} again as attempt {} of {}: the"
              + " instance running its last attempt stopped during it",
          task.sourceId(),
          task.id(),
          task.kind(),
          task.attempt(),
          attempts);
      settle(task, giveUp(task, calls, limit, attempts));
      return;
    }
    log.info(
        "Connection {} runs connection task {} of kind {}, attempt {} of {}",
        task.sourceId(),
        task.id(),
        task.kind(),
        task.attempt(),
        attempts);
    var started = System.nanoTime();
    var outcome = calls.attempt(limit);
    if (outcome == TaskAttemptOutcome.SUCCEEDED) {
      log.info(
          "Connection {} finished connection task {} of kind {} at attempt {}, in {} ms",
          task.sourceId(),
          task.id(),
          task.kind(),
          task.attempt(),
          Duration.ofNanos(System.nanoTime() - started).toMillis());
    }
    if (outcome == TaskAttemptOutcome.FAILED && isLastAttempt(task, attempts)) {
      outcome = giveUp(task, calls, limit, attempts);
    }
    settle(task, outcome);
  }

  private static boolean isLastAttempt(ClaimedConnectionTask task, int maxAttempts) {
    return task.attempt() >= maxAttempts;
  }

  /**
   * Whether the task is claimed again after the instance running its last attempt stopped during
   * it: its claim stays counted, so it is given up without another attempt, and a task that brings
   * its instance down runs out of attempts as any other does.
   */
  private static boolean isPastLastAttempt(ClaimedConnectionTask task, int maxAttempts) {
    return task.attempt() > maxAttempts;
  }

  @Override
  public void handBackEarlierClaims() {
    var handedBack = queue.releaseAll(instanceId);
    if (handedBack > 0) {
      log.info(
          "Handed back {} connection tasks an earlier run of instance {} left claimed",
          handedBack,
          instanceId);
    }
  }

  @Override
  public void drop(ClaimedConnectionTask task, String reason) {
    log.warn(
        "Dropping connection task {} of kind {} on connection {}: {}",
        task.id(),
        task.kind(),
        task.sourceId(),
        reason);
    queue.delete(task, instanceId);
  }

  /** A failed or interrupted give-up still ends the task: only an abandoned one is handed back. */
  private TaskAttemptOutcome giveUp(
      ClaimedConnectionTask task, TaskHandlerCalls calls, Duration timeLimit, int maxAttempts) {
    log.warn(
        "Giving up connection task {} of kind {} on connection {} after {} attempts",
        task.id(),
        task.kind(),
        task.sourceId(),
        maxAttempts);
    var outcome = calls.giveUp(timeLimit);
    return outcome == TaskAttemptOutcome.ABANDONED
        ? TaskAttemptOutcome.ABANDONED
        : TaskAttemptOutcome.SUCCEEDED;
  }

  private void settle(ClaimedConnectionTask task, TaskAttemptOutcome outcome) {
    switch (outcome) {
      case SUCCEEDED -> queue.delete(task, instanceId);
      case FAILED ->
          queue.retry(
              task,
              instanceId,
              ConnectionTaskAttemptPolicy.backoff(task.attempt(), backoffBase, backoffMax));
      case ABANDONED -> queue.release(task, instanceId);
    }
  }
}
