// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import java.util.Objects;

/**
 * Leadership granted in {@code term} was revoked.
 *
 * @param term the leadership term that ended
 * @param reason why it ended
 */
public record LeadershipRevocation(int term, Reason reason) {

  public LeadershipRevocation {
    if (term < 1) {
      throw new IllegalArgumentException("Leadership term must be at least 1, got " + term);
    }
    Objects.requireNonNull(reason, "reason");
  }

  /** Why leadership ended. */
  public enum Reason {
    /**
     * The Lease could not be renewed before the renew deadline, including an API outage, a lost
     * permission or another holder.
     */
    RENEWAL_FAILED,
    /** The application is stopping. */
    SHUTDOWN
  }
}
