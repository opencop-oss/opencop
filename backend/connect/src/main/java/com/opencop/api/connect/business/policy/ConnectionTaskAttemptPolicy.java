// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.policy;

import java.time.Duration;
import java.util.OptionalInt;

/**
 * How often and how far apart a connection task's attempts run. A handler may ask for fewer
 * attempts than the host allows, never more. How long each runs is {@link
 * CapabilityTimeLimitPolicy}'s.
 */
public final class ConnectionTaskAttemptPolicy {

  private ConnectionTaskAttemptPolicy() {}

  /**
   * The handler's attempt count when it asks for a positive one under the host's, else the host's.
   */
  public static int maxAttempts(OptionalInt declared, int maximum) {
    var asked = declared.orElse(maximum);
    return asked > 0 && asked < maximum ? asked : maximum;
  }

  /**
   * How long a failed task waits before its next attempt: the base delay, doubled for each attempt
   * after the first, up to the maximum.
   *
   * @param attempt the attempt that failed, from 1
   */
  public static Duration backoff(int attempt, Duration base, Duration maximum) {
    var delay = base;
    for (var failed = 1; failed < attempt && delay.compareTo(maximum) < 0; failed++) {
      delay = delay.multipliedBy(2);
    }
    return delay.compareTo(maximum) > 0 ? maximum : delay;
  }
}
