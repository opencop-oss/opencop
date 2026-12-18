// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.endpoint.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.sdk.model.cache.CacheChannel;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupOperation;
import com.opencop.websocket.ports.business.usecase.objectgroup.DeliverObjectGroupChanges;
import com.opencop.websocket.technical.concurrent.OrderedLane;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.connection.DefaultMessage;
import tools.jackson.databind.ObjectMapper;

class ObjectGroupAnnouncementsListenerTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000a51");
  private static final byte[] CHANNEL =
      CacheChannel.OBJECT_GROUP_CHANGES.name().getBytes(StandardCharsets.UTF_8);

  private final ObjectMapper json = new ObjectMapper();
  private final OrderedLane dispatchLane = mock(OrderedLane.class);
  private final DeliverObjectGroupChanges deliverer = mock(DeliverObjectGroupChanges.class);
  private final ObjectGroupAnnouncementsListener listener =
      new ObjectGroupAnnouncementsListener(json, dispatchLane, deliverer);

  /**
   * Handed, as it arrives, to the dispatch lane under its source, so a source's announcements keep
   * their order, and the Redis I/O thread does no more than read it.
   */
  @Test
  void anAnnouncementIsHandedToItsSourcesDispatchLaneAndDeliveredFromThere() {
    when(dispatchLane.submit(eq(SOURCE_ID), any())).thenReturn(true);
    var announcement =
        new ObjectGroupAnnouncement(
            SOURCE_ID, 3, List.of(new ObjectGroupOperation.Joined("object-1", "alpha")));

    listener.onMessage(new DefaultMessage(CHANNEL, json.writeValueAsBytes(announcement)), null);

    var task = ArgumentCaptor.forClass(Runnable.class);
    verify(dispatchLane).submit(eq(SOURCE_ID), task.capture());
    verifyNoInteractions(deliverer);
    task.getValue().run();
    verify(deliverer).deliver(announcement, "/topic/queue/event/" + SOURCE_ID);
  }

  /** Dropping one shows the source's browsers a gap at its next announcement: they recover. */
  @Test
  void anAnnouncementItsSourcesFullLaneRefusesIsDroppedAndLogged() {
    when(dispatchLane.submit(eq(SOURCE_ID), any())).thenReturn(false);
    var announcement = new ObjectGroupAnnouncement(SOURCE_ID, 9, List.of());
    var logger = (Logger) LoggerFactory.getLogger(ObjectGroupAnnouncementsListener.class);
    var logged = new ListAppender<ILoggingEvent>();
    logged.start();
    logger.addAppender(logged);
    try {
      listener.onMessage(new DefaultMessage(CHANNEL, json.writeValueAsBytes(announcement)), null);

      verifyNoInteractions(deliverer);
      assertThat(logged.list)
          .filteredOn(event -> event.getLevel() == Level.WARN)
          .singleElement()
          .extracting(ILoggingEvent::getFormattedMessage)
          .asString()
          .contains(SOURCE_ID.toString(), "revision 9");
    } finally {
      logger.detachAppender(logged);
    }
  }

  /** The listener's thread serves every announcement after it, so a bad one is only logged. */
  @Test
  void anUnreadableAnnouncementIsDroppedWithoutStoppingTheListener() {
    var unreadable = new DefaultMessage(CHANNEL, "{\"sourceId\":".getBytes(StandardCharsets.UTF_8));

    assertThatCode(() -> listener.onMessage(unreadable, null)).doesNotThrowAnyException();

    verifyNoInteractions(dispatchLane, deliverer);
  }
}
