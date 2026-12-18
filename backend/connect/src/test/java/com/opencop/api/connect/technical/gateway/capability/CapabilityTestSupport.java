// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.capability;

import java.time.Duration;

/** Invokes capabilities as the host does, with a grace a test can wait out. */
public final class CapabilityTestSupport {

  /** Long enough for a capability tidying up as it stops, short enough for a test to wait out. */
  public static final Duration GRACE = Duration.ofMillis(300);

  private CapabilityTestSupport() {}

  public static CapabilityInvocation invocation() {
    return new CapabilityInvocation(GRACE);
  }
}
