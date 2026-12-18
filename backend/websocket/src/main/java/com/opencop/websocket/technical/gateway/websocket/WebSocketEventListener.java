// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.gateway.websocket;

import java.util.List;
import org.springframework.stereotype.Component;

/** Hands a session's subscribe to a source's event topic to each of that topic's subscribers. */
@Component
public class WebSocketEventListener {

  private static final String EVENT_DESTINATION_PREFIX = EventTopicDestination.PREFIX;

  private final List<EventTopicSubscriber> eventTopicSubscribers;

  /**
   * @param eventTopicSubscribers called in this order for each subscribe to the event topic
   */
  public WebSocketEventListener(List<EventTopicSubscriber> eventTopicSubscribers) {
    this.eventTopicSubscribers = List.copyOf(eventTopicSubscribers);
  }

  /**
   * @param sessionId the websocket session that subscribed: what the subscribe triggers goes to it
   *     alone
   */
  public void onSubscribe(String destination, String sessionId) {
    if (destination.startsWith(EVENT_DESTINATION_PREFIX)) {
      String sourceKey = destination.replace(EVENT_DESTINATION_PREFIX, "");
      eventTopicSubscribers.forEach(
          subscriber -> subscriber.onSubscribe(sessionId, sourceKey, destination));
    }
  }
}
