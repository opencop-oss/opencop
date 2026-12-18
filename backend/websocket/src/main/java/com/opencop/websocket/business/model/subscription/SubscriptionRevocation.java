// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.business.model.subscription;

/** Why the server ends a client's subscription on its own initiative. */
public enum SubscriptionRevocation {
  /**
   * The subscriber no longer passes the destination's access check. Subscribing again is refused
   * until its access changes.
   */
  REAUTH_DENIED,
  /**
   * The server could not send what the subscription starts with, such as a snapshot. Subscribing
   * again, after a delay, may succeed.
   */
  DELIVERY_FAILED,
  /**
   * The session's lane is full: its socket fell too far behind on what is queued for it.
   * Subscribing again, after a delay, may succeed.
   */
  SESSION_BEHIND
}
