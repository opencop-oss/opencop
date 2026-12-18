// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.ports.business.usecase.objectgroup;

import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;

/** Delivers an announcement of a source's Object Group changes to this instance's sessions. */
public interface DeliverObjectGroupChanges {

  /**
   * Called for a source's announcements one at a time, in the order they arrive, and in order with
   * the source's snapshots.
   *
   * @param destination the source's event topic, which the changes are sent on
   */
  void deliver(ObjectGroupAnnouncement announcement, String destination);
}
