// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.policy;

import java.time.Duration;
import java.util.Optional;

/**
 * How long one call into a capability, an on-connect action or a connection task handler, may run.
 * A capability may ask for its own time limit; the host's maximum caps it, so no integration holds
 * a connection's actions or tasks longer than the operator allows.
 */
public final class CapabilityTimeLimitPolicy {

  private CapabilityTimeLimitPolicy() {}

  /**
   * @param declared the limit the capability asks for, if any
   * @param standard the host's limit for a capability that asks for none, or for one that is not
   *     positive
   * @param maximum the longest the host lets any call run
   */
  public static Duration timeLimit(
      Optional<Duration> declared, Duration standard, Duration maximum) {
    return declared
        .filter(CapabilityTimeLimitPolicy::isPositive)
        .map(limit -> isCapped(Optional.of(limit), maximum) ? maximum : limit)
        .orElse(standard);
  }

  /** Whether the capability asks for longer than the host allows, and so runs for less. */
  public static boolean isCapped(Optional<Duration> declared, Duration maximum) {
    return declared.filter(limit -> limit.compareTo(maximum) > 0).isPresent();
  }

  private static boolean isPositive(Duration limit) {
    return !limit.isZero() && !limit.isNegative();
  }
}
