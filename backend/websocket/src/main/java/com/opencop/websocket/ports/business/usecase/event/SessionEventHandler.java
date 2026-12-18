// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.ports.business.usecase.event;

/** Handles an event for one websocket session, such as the session subscribing to a topic. */
public interface SessionEventHandler<I> {

  /**
   * @param sessionId the websocket session the event is for; frames it causes go to that session
   *     only, not to the user's other sessions
   */
  void handle(String sessionId, I input, String destination);
}
