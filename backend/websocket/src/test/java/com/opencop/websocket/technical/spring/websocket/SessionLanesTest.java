// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.spring.websocket;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.websocket.business.model.subscription.SubscriptionRevocation;
import com.opencop.websocket.technical.concurrent.OrderedLane;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.WebSocketSession;

class SessionLanesTest {

  private static final String DESTINATION =
      "/topic/queue/event/00000000-0000-4000-8000-000000000b01";
  private static final byte[] EVENT = {1, 2, 3};
  private static final byte[] FRAME = {9, 9};
  private static final Map<String, String> HEADERS = Map.of("event-type", "object-groups.changes");
  private static final long REVOKE_WAIT_MILLIS = 2_000;
  private static final int ONE_TASK = 1;
  private static final int ROOM = 10;

  private final List<Runnable> run = new ArrayList<>();
  private final WsSessionRegistry registry = mock(WsSessionRegistry.class);
  private final OCMPMessagingTemplate template = mock(OCMPMessagingTemplate.class);
  private final SessionSubscriptionRevoker revoker = mock(SessionSubscriptionRevoker.class);

  /**
   * The frame is built once, then queued on each subscribed session's own lane: a broadcast only
   * queues, and each session's send waits for that session alone.
   */
  @Test
  void aBroadcastBuildsTheFrameOnceAndQueuesItOnEachSessionsLane() {
    var first = session("session-1");
    var second = session("session-2");
    when(registry.getDestinationSessions(DESTINATION)).thenReturn(sessions(first, second));
    when(template.frame(DESTINATION, EVENT, HEADERS, true)).thenReturn(FRAME);
    var lanes = new SessionLanes(new OrderedLane(run::add, ROOM), registry, template, revoker);

    lanes.broadcast(DESTINATION, EVENT, HEADERS, true);

    verify(template, times(1)).frame(DESTINATION, EVENT, HEADERS, true);
    verify(template, never()).sendFrame(any(), anyString(), any());
    run.forEach(Runnable::run);
    verify(template).sendFrame(first, DESTINATION, FRAME);
    verify(template).sendFrame(second, DESTINATION, FRAME);
  }

  @Test
  void aBroadcastToADestinationNobodyFollowsBuildsNothing() {
    when(registry.getDestinationSessions(DESTINATION)).thenReturn(Set.of());
    var lanes = new SessionLanes(new OrderedLane(run::add, ROOM), registry, template, revoker);

    lanes.broadcast(DESTINATION, EVENT, HEADERS, false);

    verifyNoInteractions(template);
  }

  /**
   * A session whose lane is full has its subscription ended, off the broadcasting thread, which
   * every session shares; the other sessions still get the frame.
   */
  @Test
  void aSessionWithAFullLaneHasItsSubscriptionEndedAndTheOthersStillGetTheFrame() {
    var behind = session("behind");
    var keepingUp = session("keeping-up");
    when(registry.getDestinationSessions(DESTINATION)).thenReturn(sessions(behind, keepingUp));
    when(template.frame(DESTINATION, EVENT, HEADERS, false)).thenReturn(FRAME);
    var lane = new OrderedLane(run::add, ONE_TASK);
    lane.submit("behind", () -> {});
    var lanes = new SessionLanes(lane, registry, template, revoker);

    lanes.broadcast(DESTINATION, EVENT, HEADERS, false);

    verify(revoker, timeout(REVOKE_WAIT_MILLIS))
        .revoke(behind, DESTINATION, SubscriptionRevocation.SESSION_BEHIND);
    run.forEach(Runnable::run);
    verify(template).sendFrame(keepingUp, DESTINATION, FRAME);
    verify(template, never()).sendFrame(behind, DESTINATION, FRAME);
  }

  private static UserSession session(String id) {
    var session = mock(UserSession.class);
    var ws = mock(WebSocketSession.class);
    when(ws.getId()).thenReturn(id);
    when(session.getWebsocketSession()).thenReturn(ws);
    return session;
  }

  private static Set<UserSession> sessions(UserSession... sessions) {
    return new LinkedHashSet<>(List.of(sessions));
  }
}
