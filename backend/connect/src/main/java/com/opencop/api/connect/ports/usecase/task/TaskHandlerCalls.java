// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.usecase.task;

import com.opencop.api.connect.business.model.task.TaskAttemptOutcome;
import java.time.Duration;
import java.util.Optional;
import java.util.OptionalInt;

/**
 * The calls into one claimed task's handler, as the runtime makes them: each on a thread of its
 * own, interrupted once its time limit passes.
 */
public interface TaskHandlerCalls {

  /** The time limit the handler asks for, if any. */
  Optional<Duration> declaredTimeLimit();

  /** The attempt count the handler asks for, if any. */
  OptionalInt declaredMaxAttempts();

  /** Runs one attempt at the task. */
  TaskAttemptOutcome attempt(Duration timeLimit);

  /** Lets the handler give the task up. */
  TaskAttemptOutcome giveUp(Duration timeLimit);
}
