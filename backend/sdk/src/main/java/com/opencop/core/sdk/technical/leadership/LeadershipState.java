// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

/** Where a {@link LeadershipCoordinator} stands; only {@link #LEADING} allows leader-only work. */
public enum LeadershipState {
  /** Not leading and contending for leadership; also the state before {@code start()}. */
  WAITING,
  /** This process holds leadership; leader-only work may run. */
  LEADING,
  /** Leadership was lost and the reacquire back-off is running before contention resumes. */
  LOST,
  /** Stopped with the application; terminal, the coordinator is single-use. */
  CLOSED
}
