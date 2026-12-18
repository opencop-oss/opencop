// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.model.task;

/** How one call into a task's handler ended. */
public enum TaskAttemptOutcome {
  /** The handler returned. */
  SUCCEEDED,
  /** The handler threw, or outlived its time limit and was interrupted. */
  FAILED,
  /** The connection stopped for good on this instance, or the instance stopped, first. */
  ABANDONED
}
