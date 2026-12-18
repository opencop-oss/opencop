// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.business.usecase.objectgroup;

import com.opencop.websocket.business.model.event.EventFrameType;
import com.opencop.websocket.business.model.subscription.SubscriptionRevocation;
import com.opencop.websocket.business.policy.objectgroup.ObjectGroupFramePolicy;
import com.opencop.websocket.ports.business.usecase.objectgroup.SendObjectGroupSnapshot;
import com.opencop.websocket.ports.gateway.objectgroup.ObjectGroupFrameEncoder;
import com.opencop.websocket.ports.gateway.objectgroup.ObjectGroupSnapshotReader;
import com.opencop.websocket.ports.gateway.websocket.SocketProducer;
import com.opencop.websocket.ports.gateway.websocket.SubscriptionRevoker;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Sends a session that subscribed to a source's event topic the source's Object Group Snapshot. It
 * goes to that session alone: the user's other sessions hold their own.
 *
 * <p>A snapshot that cannot be read or encoded ends the subscription. Without its snapshot the
 * client would ignore every change and could not tell one was lost; told the subscription ended, it
 * subscribes again for a fresh one.
 */
public class SendObjectGroupSnapshotUsecase implements SendObjectGroupSnapshot {

  private static final Logger log = LoggerFactory.getLogger(SendObjectGroupSnapshotUsecase.class);

  private final ObjectGroupSnapshotReader reader;
  private final ObjectGroupFrameEncoder encoder;
  private final SocketProducer producer;
  private final SubscriptionRevoker revoker;

  public SendObjectGroupSnapshotUsecase(
      ObjectGroupSnapshotReader reader,
      ObjectGroupFrameEncoder encoder,
      SocketProducer producer,
      SubscriptionRevoker revoker) {
    this.reader = reader;
    this.encoder = encoder;
    this.producer = producer;
    this.revoker = revoker;
  }

  @Override
  public void send(String sessionId, UUID sourceId, String destination) {
    byte[] payload;
    try {
      payload = encoder.snapshot(reader.read(sourceId));
    } catch (RuntimeException e) {
      log.warn(
          "Object Group Snapshot of {} for session {} failed; ending its subscription",
          sourceId,
          sessionId,
          e);
      revoker.revoke(sessionId, destination, SubscriptionRevocation.DELIVERY_FAILED);
      return;
    }
    producer.sendToSession(
        sessionId,
        destination,
        payload,
        EventFrameType.OBJECT_GROUPS_SNAPSHOT.headers(),
        ObjectGroupFramePolicy.compressed(payload));
  }
}
