// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.business.usecase.objectgroup;

import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.websocket.business.model.event.EventFrameType;
import com.opencop.websocket.business.policy.objectgroup.ObjectGroupFramePolicy;
import com.opencop.websocket.ports.business.usecase.objectgroup.DeliverObjectGroupChanges;
import com.opencop.websocket.ports.gateway.objectgroup.ObjectGroupFrameEncoder;
import com.opencop.websocket.ports.gateway.websocket.SessionQueues;

/**
 * Queues a source's Object Group changes for every session of this instance subscribed to the
 * source's event topic, as one {@code object-groups.changes} frame, on each session's own queue.
 * Each session gets them in the order they were announced, and none waits on another. A session
 * that already holds them, from a snapshot read after they committed, recognizes them by their
 * revision. A change no browser sees goes too, with no operations, so a session receives every
 * revision and can tell when one was lost.
 */
public class DeliverObjectGroupChangesUsecase implements DeliverObjectGroupChanges {

  private final ObjectGroupFrameEncoder encoder;
  private final SessionQueues sessionQueues;

  public DeliverObjectGroupChangesUsecase(
      ObjectGroupFrameEncoder encoder, SessionQueues sessionQueues) {
    this.encoder = encoder;
    this.sessionQueues = sessionQueues;
  }

  @Override
  public void deliver(ObjectGroupAnnouncement announcement, String destination) {
    var payload = encoder.changes(announcement);
    sessionQueues.broadcast(
        destination,
        payload,
        EventFrameType.OBJECT_GROUPS_CHANGES.headers(),
        ObjectGroupFramePolicy.compressed(payload));
  }
}
