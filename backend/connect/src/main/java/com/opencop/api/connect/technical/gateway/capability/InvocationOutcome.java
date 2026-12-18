// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.capability;

import java.time.Duration;

/** How one invocation of a capability's code ended. */
public sealed interface InvocationOutcome {

  Returned RETURNED = new Returned();

  /** The code returned. */
  record Returned() implements InvocationOutcome {}

  /** The code threw. */
  record Threw(Throwable cause) implements InvocationOutcome {}

  /**
   * The code outlived its time limit and was interrupted.
   *
   * @param ignoredInterruption whether it still ran once the grace to stop had passed
   */
  record TimedOut(Duration limit, boolean ignoredInterruption) implements InvocationOutcome {}

  /**
   * The call was stopped before the code ended: its lease was revoked or its caller interrupted.
   *
   * @param ignoredInterruption whether it still ran once the grace to stop had passed
   */
  record Stopped(boolean ignoredInterruption) implements InvocationOutcome {}
}
