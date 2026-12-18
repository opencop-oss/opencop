// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import java.util.Locale;

/** Bounded vocabulary for leadership transition logs and the {@code reason} metric tag. */
public enum LeadershipTransitionReason {
  /** Static leadership granted at startup. */
  STATIC_GRANT,
  /** The Kubernetes Lease was acquired. */
  ACQUIRED,
  /** fabric8 reported that renewing the Lease failed. */
  RENEWAL_FAILED,
  /**
   * This process revoked itself because its leading elector had not renewed the Lease within {@code
   * renewDeadline}.
   */
  RENEWAL_STALLED,
  /**
   * The elector read a Lease record it cannot use, for example one reset to a bare record while a
   * term ran; the term was abandoned, and leadership revoked if it was leading.
   */
  LEASE_RECORD_INVALID,
  /** The back-off after a loss elapsed and contention resumes. */
  BACKOFF_ELAPSED,
  /** An elector term ended or failed without leadership. */
  TERM_FAILED,
  /**
   * A non-leading elector term made no Lease progress within the watchdog window and was abandoned.
   */
  WATCHDOG,
  /** Stopped with the application. */
  SHUTDOWN;

  /** Lowercase tag value, for example {@code static_grant}. */
  public String tagValue() {
    return name().toLowerCase(Locale.ROOT);
  }
}
