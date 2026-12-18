// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.usecase.task;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.api.connect.business.model.task.ClaimedConnectionTask;
import com.opencop.api.connect.business.model.task.TaskAttemptOutcome;
import com.opencop.api.connect.ports.gateway.task.ConnectionTaskQueue;
import com.opencop.api.connect.ports.usecase.task.TaskHandlerCalls;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.OptionalInt;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

/**
 * How a claimed task is carried through its attempts and settled, and what each task tells the log.
 */
class RunConnectionTasksUsecaseTest {

  private static final String INSTANCE = "connect-test";
  private static final UUID TASK_ID = UUID.randomUUID();
  private static final UUID SOURCE_ID = UUID.randomUUID();
  private static final String KIND = "fetch-file";
  private static final int MAX_ATTEMPTS = 5;
  private static final ClaimedConnectionTask TASK = attempt(1);

  private final ConnectionTaskQueue queue = mock(ConnectionTaskQueue.class);
  private final TaskHandlerCalls calls = mock(TaskHandlerCalls.class);
  private final RunConnectionTasksUsecase tasks =
      new RunConnectionTasksUsecase(
          queue,
          INSTANCE,
          Duration.ofMinutes(15),
          MAX_ATTEMPTS,
          Duration.ofSeconds(30),
          Duration.ofMinutes(10),
          Duration.ofMinutes(1));
  private final Logger logger = (Logger) LoggerFactory.getLogger(RunConnectionTasksUsecase.class);
  private final ListAppender<ILoggingEvent> appender = new ListAppender<>();

  @BeforeEach
  void captureTheLog() {
    when(calls.declaredTimeLimit()).thenReturn(Optional.empty());
    when(calls.declaredMaxAttempts()).thenReturn(OptionalInt.empty());
    appender.start();
    logger.addAppender(appender);
  }

  @AfterEach
  void releaseTheLog() {
    logger.detachAppender(appender);
  }

  @Test
  void aTaskThatSucceedsLogsItsStartAndItsEnd() {
    when(calls.attempt(any())).thenReturn(TaskAttemptOutcome.SUCCEEDED);

    tasks.carryOut(TASK, calls);

    assertThat(infoLines())
        .satisfiesExactly(
            started ->
                assertThat(started)
                    .contains("runs connection task " + TASK.id())
                    .contains("attempt 1 of 5"),
            finished ->
                assertThat(finished)
                    .contains("finished connection task " + TASK.id())
                    .contains("at attempt 1"));
    verify(queue).delete(TASK, INSTANCE);
  }

  @Test
  void aFailedAttemptLogsItsStartOnly() {
    when(calls.attempt(any())).thenReturn(TaskAttemptOutcome.FAILED);

    tasks.carryOut(TASK, calls);

    assertThat(infoLines())
        .singleElement()
        .satisfies(started -> assertThat(started).contains("runs connection task " + TASK.id()));
    verify(queue).retry(eq(TASK), eq(INSTANCE), any());
  }

  /** A last attempt and its give-up run under one claim, which outlasts them both by the margin. */
  @Test
  void aClaimLastsForTwoTimeLimitsAndTheMargin() {
    var sourceId = UUID.randomUUID();
    var integrationId = UUID.randomUUID();

    tasks.claim(sourceId, integrationId, Set.of(KIND), 3);

    verify(queue).claim(sourceId, integrationId, Set.of(KIND), INSTANCE, 3, Duration.ofMinutes(31));
  }

  @Test
  void aFailedAttemptBeforeTheLastIsTriedAgainWithoutGivingUp() {
    when(calls.attempt(any())).thenReturn(TaskAttemptOutcome.FAILED);

    tasks.carryOut(attempt(MAX_ATTEMPTS - 1), calls);

    verify(calls, never()).giveUp(any());
    verify(queue).retry(eq(attempt(MAX_ATTEMPTS - 1)), eq(INSTANCE), any());
    verify(queue, never()).delete(any(), any());
  }

  @Test
  void aFailedLastAttemptIsGivenUpAndTheTaskDeleted() {
    var last = attempt(MAX_ATTEMPTS);
    when(calls.attempt(any())).thenReturn(TaskAttemptOutcome.FAILED);
    when(calls.giveUp(any())).thenReturn(TaskAttemptOutcome.SUCCEEDED);

    tasks.carryOut(last, calls);

    verify(calls).giveUp(Duration.ofMinutes(15));
    verify(queue).delete(last, INSTANCE);
    verify(queue, never()).retry(any(), any(), any());
  }

  /**
   * Claimed again after an instance stopped during its last attempt: a task that brings its
   * instance down is not run again on every start.
   */
  @Test
  void aTaskClaimedPastItsLastAttemptIsGivenUpWithoutAnotherAttempt() {
    var past = attempt(MAX_ATTEMPTS + 1);
    when(calls.giveUp(any())).thenReturn(TaskAttemptOutcome.SUCCEEDED);

    tasks.carryOut(past, calls);

    verify(calls, never()).attempt(any());
    verify(calls).giveUp(any());
    verify(queue).delete(past, INSTANCE);
    verify(queue, never()).retry(any(), any(), any());
  }

  @Test
  void aTaskClaimedPastItsLastAttemptWhoseGiveUpIsAbandonedIsHandedBack() {
    var past = attempt(MAX_ATTEMPTS + 1);
    when(calls.giveUp(any())).thenReturn(TaskAttemptOutcome.ABANDONED);

    tasks.carryOut(past, calls);

    verify(calls, never()).attempt(any());
    verify(queue).release(past, INSTANCE);
    verify(queue, never()).delete(any(), any());
  }

  @Test
  void aHandlerAskingForFewerAttemptsIsGivenUpAtItsOwnLast() {
    var second = attempt(2);
    when(calls.declaredMaxAttempts()).thenReturn(OptionalInt.of(2));
    when(calls.attempt(any())).thenReturn(TaskAttemptOutcome.FAILED);
    when(calls.giveUp(any())).thenReturn(TaskAttemptOutcome.SUCCEEDED);

    tasks.carryOut(second, calls);

    verify(calls).giveUp(any());
    verify(queue).delete(second, INSTANCE);
  }

  /** The connection stopped during the give-up: the task goes back, to be given up again. */
  @Test
  void anAbandonedGiveUpHandsTheTaskBack() {
    var last = attempt(MAX_ATTEMPTS);
    when(calls.attempt(any())).thenReturn(TaskAttemptOutcome.FAILED);
    when(calls.giveUp(any())).thenReturn(TaskAttemptOutcome.ABANDONED);

    tasks.carryOut(last, calls);

    verify(queue).release(last, INSTANCE);
    verify(queue, never()).delete(any(), any());
    verify(queue, never()).retry(any(), any(), any());
  }

  /** Only an abandoned give-up is handed back: one that failed still ends the task. */
  @Test
  void aFailedGiveUpStillEndsTheTask() {
    var last = attempt(MAX_ATTEMPTS);
    when(calls.attempt(any())).thenReturn(TaskAttemptOutcome.FAILED);
    when(calls.giveUp(any())).thenReturn(TaskAttemptOutcome.FAILED);

    tasks.carryOut(last, calls);

    verify(queue).delete(last, INSTANCE);
    verify(queue, never()).release(any(), any());
  }

  @Test
  void anAbandonedAttemptHandsTheTaskBackWithoutGivingUp() {
    var last = attempt(MAX_ATTEMPTS);
    when(calls.attempt(any())).thenReturn(TaskAttemptOutcome.ABANDONED);

    tasks.carryOut(last, calls);

    verify(calls, never()).giveUp(any());
    verify(queue).release(last, INSTANCE);
  }

  private static ClaimedConnectionTask attempt(int attempt) {
    return new ClaimedConnectionTask(TASK_ID, SOURCE_ID, KIND, "{}", attempt);
  }

  private List<String> infoLines() {
    return appender.list.stream()
        .filter(event -> event.getLevel() == Level.INFO)
        .map(ILoggingEvent::getFormattedMessage)
        .toList();
  }
}
