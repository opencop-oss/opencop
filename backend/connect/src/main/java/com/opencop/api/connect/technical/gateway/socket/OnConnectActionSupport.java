// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import com.opencop.api.connect.business.policy.CapabilityTimeLimitPolicy;
import com.opencop.api.connect.technical.gateway.capability.CapabilityInvocation;
import com.opencop.core.sdk.ports.integration.connection.behavior.capability.OnConnectAction;
import java.time.Duration;
import java.util.Objects;

/**
 * How every connection's on-connect actions are invoked, and how long each may run.
 *
 * @param timeout how long one attempt of an action that declares no time limit may run before it is
 *     interrupted
 * @param maximumTimeout the longest any attempt may run, whatever its action declares
 * @param invocation invokes the actions, as it invokes connection task handlers
 */
public record OnConnectActionSupport(
    Duration timeout, Duration maximumTimeout, CapabilityInvocation invocation) {

  public OnConnectActionSupport {
    Objects.requireNonNull(invocation, "invocation");
    requirePositive(timeout, "timeout");
    requirePositive(maximumTimeout, "maximumTimeout");
    if (timeout.compareTo(maximumTimeout) > 0) {
      throw new IllegalArgumentException("timeout must not exceed maximumTimeout");
    }
  }

  /** How long one attempt of this action may run before it is interrupted. */
  public Duration timeLimit(OnConnectAction<?> action) {
    return CapabilityTimeLimitPolicy.timeLimit(action.timeLimit(), timeout, maximumTimeout);
  }

  private static void requirePositive(Duration duration, String name) {
    Objects.requireNonNull(duration, name);
    if (duration.isZero() || duration.isNegative()) {
      throw new IllegalArgumentException(name + " must be positive");
    }
  }
}
