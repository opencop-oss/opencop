// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.spring.websocket;

import com.opencop.websocket.business.model.subscription.SubscriptionRevocation;
import com.opencop.websocket.ports.gateway.websocket.SessionQueues;
import com.opencop.websocket.technical.concurrent.OrderedLane;
import java.util.Map;
import java.util.Objects;

/**
 * Each websocket session's own lane: the work and frames queued for one session run one at a time,
 * in order, on that session's own thread, keyed by its websocket session id. A slow socket, or a
 * session that subscribes over and over, holds up only its own lane.
 *
 * <p>A session's lane holds a bounded number of tasks. A frame refused because the lane is full
 * ends the session's subscription to its destination, on a thread of its own, so that the caller,
 * possibly a listener every session shares, never writes to a socket.
 */
public class SessionLanes implements SessionQueues {

  private final OrderedLane lane;
  private final WsSessionRegistry registry;
  private final OCMPMessagingTemplate template;
  private final SessionSubscriptionRevoker revoker;

  public SessionLanes(
      OrderedLane lane,
      WsSessionRegistry registry,
      OCMPMessagingTemplate template,
      SessionSubscriptionRevoker revoker) {
    this.lane = Objects.requireNonNull(lane, "lane");
    this.registry = Objects.requireNonNull(registry, "registry");
    this.template = Objects.requireNonNull(template, "template");
    this.revoker = Objects.requireNonNull(revoker, "revoker");
  }

  @Override
  public void broadcast(
      String destination, byte[] event, Map<String, String> headers, boolean compress) {
    var sessions = registry.getDestinationSessions(destination);
    if (sessions.isEmpty()) {
      return;
    }
    var frame = template.frame(destination, event, headers, compress);
    for (var session : sessions) {
      var queued =
          lane.submit(
              session.getWebsocketSession().getId(),
              () -> template.sendFrame(session, destination, frame));
      if (!queued) {
        Thread.startVirtualThread(
            () -> revoker.revoke(session, destination, SubscriptionRevocation.SESSION_BEHIND));
      }
    }
  }

  /**
   * Runs the task on the session's own lane, after everything queued for it before. Returns {@code
   * false}, without running it, when the session's lane is full.
   */
  public boolean submit(String sessionId, Runnable task) {
    return lane.submit(sessionId, task);
  }
}
