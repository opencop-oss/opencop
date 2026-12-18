// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.endpoint.objectgroup;

import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.websocket.ports.business.usecase.objectgroup.DeliverObjectGroupChanges;
import com.opencop.websocket.technical.concurrent.OrderedLane;
import com.opencop.websocket.technical.gateway.websocket.EventTopicDestination;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.connection.Message;
import org.springframework.data.redis.connection.MessageListener;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

/**
 * Hands each announcement of a source's Object Group changes, in the order they arrive, to the
 * dispatch lane under the source's id, which delivers them one at a time to the queues of the
 * sessions subscribed to the source. Its thread is the Redis connection's own I/O thread, shared
 * with other connections, so it only reads the announcement and hands it on: encoding, compressing
 * and queueing a frame for every session happen on the lane.
 *
 * <p>Dispatching is CPU work alone, never a socket or a database read, so a source's lane waits on
 * no session. An announcement refused because its source's lane is full is dropped: the source's
 * next announcement shows its browsers the gap, and they subscribe again.
 */
public class ObjectGroupAnnouncementsListener implements MessageListener {

  private static final Logger log = LoggerFactory.getLogger(ObjectGroupAnnouncementsListener.class);

  private final ObjectMapper objectMapper;
  private final OrderedLane dispatchLane;
  private final DeliverObjectGroupChanges deliverer;

  public ObjectGroupAnnouncementsListener(
      ObjectMapper objectMapper, OrderedLane dispatchLane, DeliverObjectGroupChanges deliverer) {
    this.objectMapper = objectMapper;
    this.dispatchLane = dispatchLane;
    this.deliverer = deliverer;
  }

  @Override
  public void onMessage(Message message, byte[] pattern) {
    ObjectGroupAnnouncement announcement;
    try {
      announcement = objectMapper.readValue(message.getBody(), ObjectGroupAnnouncement.class);
    } catch (JacksonException e) {
      log.warn("Dropped an unreadable Object Group announcement", e);
      return;
    }
    var destination = EventTopicDestination.of(announcement.sourceId());
    var queued =
        dispatchLane.submit(
            announcement.sourceId(), () -> deliverer.deliver(announcement, destination));
    if (!queued) {
      log.warn(
          "Dropped the Object Group announcement of source {} at revision {}: its dispatch lane is"
              + " full; its browsers will see the gap and subscribe again",
          announcement.sourceId(),
          announcement.revision());
    }
  }
}
