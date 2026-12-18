// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.gateway.websocket;

/**
 * Something a session's subscribe to a source's event topic triggers. Subscribers run in the order
 * of their beans' {@code @Order}; unordered ones run last.
 */
@FunctionalInterface
public interface EventTopicSubscriber {

  /**
   * @param sessionId the websocket session that subscribed; what this sends goes to it alone
   * @param topicId the id the topic's destination names, such as a source's
   * @param destination the topic the session subscribed to
   */
  void onSubscribe(String sessionId, String topicId, String destination);
}
