// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

/**
 * Leadership was granted to this process.
 *
 * <p>Every grant resumes recurring leader-only work. Work that must run once per process claims
 * itself on the first grant that is still current when it runs, not on the first grant the process
 * received: an earlier grant may already have been overtaken by a revoke.
 *
 * @param term this process's leadership-term counter, starting at 1 and increasing by one per
 *     grant; it is not the Lease's {@code leaseTransitions}
 */
public record LeadershipGrant(int term) {

  public LeadershipGrant {
    if (term < 1) {
      throw new IllegalArgumentException("Leadership term must be at least 1, got " + term);
    }
  }
}
