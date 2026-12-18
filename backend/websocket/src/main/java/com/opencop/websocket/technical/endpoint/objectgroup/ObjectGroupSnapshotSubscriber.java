// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.endpoint.objectgroup;

import com.opencop.websocket.business.model.subscription.SubscriptionRevocation;
import com.opencop.websocket.ports.business.usecase.objectgroup.SendObjectGroupSnapshot;
import com.opencop.websocket.ports.gateway.websocket.SubscriptionRevoker;
import com.opencop.websocket.technical.gateway.websocket.EventTopicSubscriber;
import com.opencop.websocket.technical.spring.websocket.SessionLanes;
import com.opencop.websocket.technical.spring.websocket.WsSessionRegistry;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Answers a subscribe to a source's event topic with the source's Object Group Snapshot, read and
 * sent on the subscribing session's own lane, off the subscribing thread. Changes of the source
 * reach the session through the same lane, so it gets them in order with its snapshot, and only its
 * own subscribes wait for its reads.
 *
 * <p>A session has at most one snapshot of a topic waiting: a subscribe while one waits adds none,
 * since the waiting one reads the state when its turn comes. A snapshot whose session has left the
 * topic by then is not read. A session whose lane is full has its subscription ended, so that its
 * client subscribes again.
 */
public class ObjectGroupSnapshotSubscriber implements EventTopicSubscriber {

  private final SessionLanes lanes;
  private final SendObjectGroupSnapshot sender;
  private final WsSessionRegistry registry;
  private final SubscriptionRevoker revoker;
  private final Set<WaitingSnapshot> waiting = ConcurrentHashMap.newKeySet();

  public ObjectGroupSnapshotSubscriber(
      SessionLanes lanes,
      SendObjectGroupSnapshot sender,
      WsSessionRegistry registry,
      SubscriptionRevoker revoker) {
    this.lanes = lanes;
    this.sender = sender;
    this.registry = registry;
    this.revoker = revoker;
  }

  /**
   * @param topicId the event topic's id, which the subscribe flow has already checked is a UUID
   */
  @Override
  public void onSubscribe(String sessionId, String topicId, String destination) {
    var snapshot = new WaitingSnapshot(sessionId, destination);
    if (!waiting.add(snapshot)) {
      return;
    }
    UUID sourceId = UUID.fromString(topicId);
    var queued =
        lanes.submit(
            sessionId,
            () -> {
              waiting.remove(snapshot);
              if (subscribed(sessionId, destination)) {
                sender.send(sessionId, sourceId, destination);
              }
            });
    if (!queued) {
      waiting.remove(snapshot);
      revoker.revoke(sessionId, destination, SubscriptionRevocation.SESSION_BEHIND);
    }
  }

  private boolean subscribed(String sessionId, String destination) {
    return registry
        .findSession(sessionId)
        .filter(session -> session.isSubscribed(destination))
        .isPresent();
  }

  /** A session's snapshot of one topic, queued and not yet started. */
  private record WaitingSnapshot(String sessionId, String destination) {}
}
