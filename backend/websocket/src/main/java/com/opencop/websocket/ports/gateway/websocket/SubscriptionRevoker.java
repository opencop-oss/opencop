// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.ports.gateway.websocket;

import com.opencop.websocket.business.model.subscription.SubscriptionRevocation;

/**
 * Ends a session's subscription on the server's initiative, and tells its client why, so that the
 * client and the server agree the subscription is gone.
 */
public interface SubscriptionRevoker {

  /**
   * Ends the subscription of the local websocket session with this id to the destination. Returns
   * whether the session was subscribed to it.
   */
  boolean revoke(String sessionId, String destination, SubscriptionRevocation revocation);
}
