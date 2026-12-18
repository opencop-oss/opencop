// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.nudge;

/**
 * A wake-up the host sends the Connect instances: the channel they listen on, and, as its payload,
 * the nudge itself. Losing one only delays what it announces until the instances' next poll.
 */
public interface Nudge {

  /** The channel the nudge is sent on. */
  String channel();
}
