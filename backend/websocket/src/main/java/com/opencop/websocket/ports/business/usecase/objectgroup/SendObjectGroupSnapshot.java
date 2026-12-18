// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.ports.business.usecase.objectgroup;

import java.util.UUID;

/** Sends a session the Object Group Snapshot of a source whose event topic it subscribed to. */
public interface SendObjectGroupSnapshot {

  /**
   * @param sessionId the websocket session that subscribed; the snapshot goes to it alone, not to
   *     the user's other sessions
   * @param destination the source's event topic, which the snapshot is sent on
   */
  void send(String sessionId, UUID sourceId, String destination);
}
