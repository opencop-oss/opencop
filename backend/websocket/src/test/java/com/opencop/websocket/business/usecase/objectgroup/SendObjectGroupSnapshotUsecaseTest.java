// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.business.usecase.objectgroup;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import com.opencop.websocket.business.model.objectgroup.ObjectGroupSnapshot;
import com.opencop.websocket.business.model.subscription.SubscriptionRevocation;
import com.opencop.websocket.ports.gateway.objectgroup.ObjectGroupFrameEncoder;
import com.opencop.websocket.ports.gateway.objectgroup.ObjectGroupSnapshotReader;
import com.opencop.websocket.ports.gateway.websocket.SocketProducer;
import com.opencop.websocket.ports.gateway.websocket.SubscriptionRevoker;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class SendObjectGroupSnapshotUsecaseTest {

  private static final String SESSION_ID = "session-1";
  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000a01");
  private static final String DESTINATION = "/topic/queue/event/" + SOURCE_ID;
  // About what a source with 27,000 Memberships of UUID objects encodes to.
  private static final int LARGE_PAYLOAD_BYTES = 1024 * 1024;

  private final ObjectGroupSnapshotReader reader = mock(ObjectGroupSnapshotReader.class);
  private final ObjectGroupFrameEncoder encoder = mock(ObjectGroupFrameEncoder.class);
  private final SocketProducer producer = mock(SocketProducer.class);
  private final SubscriptionRevoker revoker = mock(SubscriptionRevoker.class);
  private final SendObjectGroupSnapshotUsecase usecase =
      new SendObjectGroupSnapshotUsecase(reader, encoder, producer, revoker);

  @Test
  void sendsTheSourcesSnapshotToTheSubscribingSessionTypedAsASnapshot() {
    var snapshot = new ObjectGroupSnapshot(7, List.of(), List.of());
    var payload = new byte[] {1, 2};
    when(reader.read(SOURCE_ID)).thenReturn(snapshot);
    when(encoder.snapshot(snapshot)).thenReturn(payload);

    usecase.send(SESSION_ID, SOURCE_ID, DESTINATION);

    verify(producer)
        .sendToSession(
            SESSION_ID,
            DESTINATION,
            payload,
            Map.of("event-type", "object-groups.snapshot", "event-version", "1"),
            false);
    verifyNoMoreInteractions(producer);
    verifyNoInteractions(revoker);
  }

  /**
   * A source with many Memberships gets its snapshot gzip-compressed, to stay under the session's
   * send buffer.
   */
  @Test
  void aLargeSnapshotIsCompressed() {
    var snapshot = new ObjectGroupSnapshot(7, List.of(), List.of());
    var largePayload = new byte[LARGE_PAYLOAD_BYTES];
    when(reader.read(SOURCE_ID)).thenReturn(snapshot);
    when(encoder.snapshot(snapshot)).thenReturn(largePayload);

    usecase.send(SESSION_ID, SOURCE_ID, DESTINATION);

    verify(producer)
        .sendToSession(
            SESSION_ID,
            DESTINATION,
            largePayload,
            Map.of("event-type", "object-groups.snapshot", "event-version", "1"),
            true);
  }

  /**
   * Without its snapshot the client would ignore every change, so a snapshot that cannot be read
   * ends the subscription, telling the client to subscribe again.
   */
  @Test
  void aSnapshotThatCannotBeReadEndsTheSubscription() {
    when(reader.read(SOURCE_ID)).thenThrow(new IllegalStateException("database unavailable"));

    usecase.send(SESSION_ID, SOURCE_ID, DESTINATION);

    verify(revoker).revoke(SESSION_ID, DESTINATION, SubscriptionRevocation.DELIVERY_FAILED);
    verifyNoInteractions(producer);
  }

  @Test
  void aSnapshotThatCannotBeEncodedEndsTheSubscription() {
    var snapshot = new ObjectGroupSnapshot(7, List.of(), List.of());
    when(reader.read(SOURCE_ID)).thenReturn(snapshot);
    when(encoder.snapshot(snapshot)).thenThrow(new IllegalArgumentException("unencodable"));

    usecase.send(SESSION_ID, SOURCE_ID, DESTINATION);

    verify(revoker).revoke(SESSION_ID, DESTINATION, SubscriptionRevocation.DELIVERY_FAILED);
    verifyNoInteractions(producer);
  }
}
