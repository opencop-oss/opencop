// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

/**
 * Receives leadership grants and revokes from a {@link LeadershipCoordinator}.
 *
 * <p>Callbacks run on the coordinator's single {@code leadership-events-<role>} thread, strictly in
 * order and never concurrently. Keep them short and hand long work to your own thread. By the time
 * a callback runs the state may already have moved on, so check {@link
 * LeadershipCoordinator#isLeader()} before starting long work.
 *
 * <p>In static mode, startup waits for {@link #onGranted} on every listener registered before the
 * coordinator starts, and an exception there fails startup. A listener registered later gets the
 * grant replayed asynchronously, and an exception there is only logged. In Lease mode exceptions
 * are logged and do not affect leadership.
 *
 * <p>The {@code SHUTDOWN} revoke is best-effort (see {@link LeadershipCoordinator}). Spring's task
 * executors and schedulers may already be shutting down when it arrives, so a revoke handler
 * signals its own threads rather than submitting new work.
 */
public interface LeadershipListener {

  /** Leadership was granted; start or resume leader-only work. */
  void onGranted(LeadershipGrant grant);

  /** Leadership was revoked; pause leader-only work. */
  void onRevoked(LeadershipRevocation revocation);
}
