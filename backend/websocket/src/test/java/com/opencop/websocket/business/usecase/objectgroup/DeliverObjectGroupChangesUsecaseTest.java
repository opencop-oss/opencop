// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.business.usecase.objectgroup;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupOperation;
import com.opencop.websocket.ports.gateway.objectgroup.ObjectGroupFrameEncoder;
import com.opencop.websocket.ports.gateway.websocket.SessionQueues;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class DeliverObjectGroupChangesUsecaseTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000e01");
  private static final String DESTINATION = "/topic/queue/event/" + SOURCE_ID;
  private static final byte[] PAYLOAD = {4, 2};
  // Over the compression threshold, as a members operation listing a few thousand UUID objects is.
  private static final int LARGE_PAYLOAD_BYTES = 128 * 1024;

  private final ObjectGroupFrameEncoder encoder = mock(ObjectGroupFrameEncoder.class);
  private final SessionQueues sessionQueues = mock(SessionQueues.class);
  private final DeliverObjectGroupChangesUsecase usecase =
      new DeliverObjectGroupChangesUsecase(encoder, sessionQueues);

  @Test
  void theChangesReachEverySessionOfTheSourcesEventTopicTypedAsChanges() {
    var announcement =
        new ObjectGroupAnnouncement(
            SOURCE_ID, 6, List.of(new ObjectGroupOperation.Joined("object-1", "alpha")));
    when(encoder.changes(announcement)).thenReturn(PAYLOAD);

    usecase.deliver(announcement, DESTINATION);

    verify(sessionQueues)
        .broadcast(
            DESTINATION,
            PAYLOAD,
            Map.of("event-type", "object-groups.changes", "event-version", "1"),
            false);
  }

  /** A changes frame can list as many Memberships as a snapshot, and is compressed as one is. */
  @Test
  void aLargeChangesFrameIsCompressed() {
    var announcement = new ObjectGroupAnnouncement(SOURCE_ID, 7, List.of());
    var largePayload = new byte[LARGE_PAYLOAD_BYTES];
    when(encoder.changes(announcement)).thenReturn(largePayload);

    usecase.deliver(announcement, DESTINATION);

    verify(sessionQueues)
        .broadcast(
            DESTINATION,
            largePayload,
            Map.of("event-type", "object-groups.changes", "event-version", "1"),
            true);
  }
}
