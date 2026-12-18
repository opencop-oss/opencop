// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.gateway.websocket;

import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import java.util.List;
import org.junit.jupiter.api.Test;

class WebSocketEventListenerTest {

  private static final String SESSION_ID = "session-1";
  private static final String TOPIC_ID = "00000000-0000-4000-8000-000000000c01";
  private static final String DESTINATION = "/topic/queue/event/" + TOPIC_ID;

  private final EventTopicSubscriber first = mock(EventTopicSubscriber.class);
  private final EventTopicSubscriber second = mock(EventTopicSubscriber.class);
  private final WebSocketEventListener listener =
      new WebSocketEventListener(List.of(first, second));

  @Test
  void anEventTopicSubscribeReachesEverySubscriberInTheirOrder() {
    listener.onSubscribe(DESTINATION, SESSION_ID);

    var order = inOrder(first, second);
    order.verify(first).onSubscribe(SESSION_ID, TOPIC_ID, DESTINATION);
    order.verify(second).onSubscribe(SESSION_ID, TOPIC_ID, DESTINATION);
  }

  @Test
  void aSubscribeToAnotherTopicReachesNoSubscriber() {
    listener.onSubscribe("/topic/watchbox/" + TOPIC_ID, SESSION_ID);

    verifyNoInteractions(first, second);
  }
}
