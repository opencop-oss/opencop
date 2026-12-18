// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.endpoint.objectgroup;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.websocket.business.model.subscription.SubscriptionRevocation;
import com.opencop.websocket.ports.business.usecase.objectgroup.SendObjectGroupSnapshot;
import com.opencop.websocket.ports.gateway.websocket.SubscriptionRevoker;
import com.opencop.websocket.technical.spring.websocket.SessionLanes;
import com.opencop.websocket.technical.spring.websocket.UserSession;
import com.opencop.websocket.technical.spring.websocket.WsSessionRegistry;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class ObjectGroupSnapshotSubscriberTest {

  private static final String SESSION_ID = "session-1";
  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000c01");
  private static final String DESTINATION = "/topic/queue/event/" + SOURCE_ID;

  private final SessionLanes lanes = mock(SessionLanes.class);
  private final SendObjectGroupSnapshot sender = mock(SendObjectGroupSnapshot.class);
  private final WsSessionRegistry registry = mock(WsSessionRegistry.class);
  private final SubscriptionRevoker revoker = mock(SubscriptionRevoker.class);
  private final UserSession session = mock(UserSession.class);
  private final ObjectGroupSnapshotSubscriber subscriber =
      new ObjectGroupSnapshotSubscriber(lanes, sender, registry, revoker);

  @BeforeEach
  void aSubscribedSessionWithRoomInItsLane() {
    when(lanes.submit(eq(SESSION_ID), any())).thenReturn(true);
    when(registry.findSession(SESSION_ID)).thenReturn(Optional.of(session));
    when(session.isSubscribed(DESTINATION)).thenReturn(true);
  }

  /** The read waits only behind the subscribing session's own work, never behind another's. */
  @Test
  void theSnapshotIsReadAndSentOnTheSubscribingSessionsLane() {
    subscriber.onSubscribe(SESSION_ID, SOURCE_ID.toString(), DESTINATION);

    var task = queuedTask();
    verifyNoInteractions(sender);
    task.run();

    verify(sender).send(SESSION_ID, SOURCE_ID, DESTINATION);
  }

  /** The waiting snapshot reads the state when its turn comes, so one more would add nothing. */
  @Test
  void aSubscribeWhileTheSessionsSnapshotWaitsQueuesNoOther() {
    subscriber.onSubscribe(SESSION_ID, SOURCE_ID.toString(), DESTINATION);
    subscriber.onSubscribe(SESSION_ID, SOURCE_ID.toString(), DESTINATION);

    verify(lanes, times(1)).submit(eq(SESSION_ID), any());
  }

  /** Once the waiting snapshot has started, a new subscribe needs one of its own. */
  @Test
  void aSubscribeAfterTheSnapshotStartedQueuesAnother() {
    subscriber.onSubscribe(SESSION_ID, SOURCE_ID.toString(), DESTINATION);
    queuedTask().run();

    subscriber.onSubscribe(SESSION_ID, SOURCE_ID.toString(), DESTINATION);

    verify(lanes, times(2)).submit(eq(SESSION_ID), any());
  }

  /** A session that unsubscribed, or left, while its snapshot waited costs no read. */
  @Test
  void aSnapshotWhoseSessionLeftTheTopicIsNotRead() {
    subscriber.onSubscribe(SESSION_ID, SOURCE_ID.toString(), DESTINATION);
    when(session.isSubscribed(DESTINATION)).thenReturn(false);

    queuedTask().run();

    verify(sender, never()).send(any(), any(), any());
  }

  /** A session too far behind gets told to subscribe again rather than grow its lane. */
  @Test
  void aFullLaneEndsTheSubscriptionAndLeavesNoSnapshotWaiting() {
    when(lanes.submit(eq(SESSION_ID), any())).thenReturn(false);

    subscriber.onSubscribe(SESSION_ID, SOURCE_ID.toString(), DESTINATION);

    verify(revoker).revoke(SESSION_ID, DESTINATION, SubscriptionRevocation.SESSION_BEHIND);
    when(lanes.submit(eq(SESSION_ID), any())).thenReturn(true);
    subscriber.onSubscribe(SESSION_ID, SOURCE_ID.toString(), DESTINATION);
    verify(lanes, times(2)).submit(eq(SESSION_ID), any());
  }

  private Runnable queuedTask() {
    var task = ArgumentCaptor.forClass(Runnable.class);
    verify(lanes).submit(eq(SESSION_ID), task.capture());
    return task.getValue();
  }
}
