// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.component.support.assertion;

import static com.opencop.websocket.component.support.assertion.EventTopicFrames.EVENT_TYPE;
import static com.opencop.websocket.component.support.assertion.EventTopicFrames.EVENT_VERSION;
import static com.opencop.websocket.component.support.assertion.EventTopicFrames.FIRST_VERSION;
import static com.opencop.websocket.component.support.assertion.EventTopicFrames.eventDestination;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import opencop.core.proto.websocket.SocketProtos.SocketMessage;

/** Object Group frames on a source's event topic. */
public final class ObjectGroupFrames {

  public static final String OBJECT_GROUPS_SNAPSHOT = "object-groups.snapshot";

  private ObjectGroupFrames() {}

  /** Asserts the topic's Object Group Snapshot frame. */
  public static void assertObjectGroupSnapshotFrame(SocketMessage frame, UUID topicId) {
    assertThat(frame.getType()).isEqualTo(SocketMessage.Type.SEND);
    assertThat(frame.getDestination()).isEqualTo(eventDestination(topicId));
    assertThat(frame.getHeadersMap())
        .containsEntry(EVENT_TYPE, OBJECT_GROUPS_SNAPSHOT)
        .containsEntry(EVENT_VERSION, FIRST_VERSION);
  }
}
