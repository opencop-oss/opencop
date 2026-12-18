// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.spring.config;

import com.opencop.core.sdk.model.cache.CacheChannel;
import com.opencop.websocket.business.usecase.objectgroup.DeliverObjectGroupChangesUsecase;
import com.opencop.websocket.business.usecase.objectgroup.SendObjectGroupSnapshotUsecase;
import com.opencop.websocket.ports.business.usecase.objectgroup.DeliverObjectGroupChanges;
import com.opencop.websocket.ports.business.usecase.objectgroup.SendObjectGroupSnapshot;
import com.opencop.websocket.ports.gateway.objectgroup.ObjectGroupFrameEncoder;
import com.opencop.websocket.ports.gateway.objectgroup.ObjectGroupSnapshotReader;
import com.opencop.websocket.ports.gateway.websocket.SessionQueues;
import com.opencop.websocket.ports.gateway.websocket.SocketProducer;
import com.opencop.websocket.ports.gateway.websocket.SubscriptionRevoker;
import com.opencop.websocket.technical.concurrent.OrderedLane;
import com.opencop.websocket.technical.endpoint.objectgroup.ObjectGroupAnnouncementsListener;
import com.opencop.websocket.technical.endpoint.objectgroup.ObjectGroupSnapshotSubscriber;
import com.opencop.websocket.technical.gateway.objectgroup.JpaObjectGroupSnapshotReader;
import com.opencop.websocket.technical.gateway.objectgroup.ObjectGroupSnapshotJpaRepository;
import com.opencop.websocket.technical.gateway.objectgroup.ProtobufObjectGroupFrameEncoder;
import com.opencop.websocket.technical.gateway.websocket.EventTopicSubscriber;
import com.opencop.websocket.technical.spring.listener.OrderedRedisListenerRegistration;
import com.opencop.websocket.technical.spring.websocket.SessionLanes;
import com.opencop.websocket.technical.spring.websocket.WsSessionRegistry;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.task.VirtualThreadTaskExecutor;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.transaction.PlatformTransactionManager;
import tools.jackson.databind.ObjectMapper;

/** Object Group delivery over the source's event topic. */
@Configuration(proxyBeanMethods = false)
public class ObjectGroupConfiguration {

  // How many announcements of one source may wait to be dispatched, the running one included. Each
  // takes a few milliseconds at most, so a source this far behind is far past anything the
  // processor publishes; one dropped past it shows the source's browsers a gap.
  private static final int MAX_ANNOUNCEMENTS_WAITING_PER_SOURCE = 1_000;

  @Bean
  ObjectGroupSnapshotReader objectGroupSnapshotReader(
      ObjectGroupSnapshotJpaRepository repository, PlatformTransactionManager transactionManager) {
    return new JpaObjectGroupSnapshotReader(repository, transactionManager);
  }

  @Bean
  ObjectGroupFrameEncoder objectGroupFrameEncoder() {
    return new ProtobufObjectGroupFrameEncoder();
  }

  @Bean
  SendObjectGroupSnapshot sendObjectGroupSnapshot(
      ObjectGroupSnapshotReader objectGroupSnapshotReader,
      ObjectGroupFrameEncoder objectGroupFrameEncoder,
      SocketProducer socketProducer,
      SubscriptionRevoker subscriptionRevoker) {
    return new SendObjectGroupSnapshotUsecase(
        objectGroupSnapshotReader, objectGroupFrameEncoder, socketProducer, subscriptionRevoker);
  }

  @Bean
  DeliverObjectGroupChanges deliverObjectGroupChanges(
      ObjectGroupFrameEncoder objectGroupFrameEncoder, SessionQueues sessionQueues) {
    return new DeliverObjectGroupChangesUsecase(objectGroupFrameEncoder, sessionQueues);
  }

  /**
   * Runs before the event topic's other subscribers: it only queues the snapshot, while the first
   * load runs on the subscribing thread and would otherwise hold the snapshot back.
   */
  @Bean
  @Order(Ordered.HIGHEST_PRECEDENCE)
  EventTopicSubscriber objectGroupSnapshotSubscriber(
      SessionLanes sessionLanes,
      SendObjectGroupSnapshot sendObjectGroupSnapshot,
      WsSessionRegistry registry,
      SubscriptionRevoker subscriptionRevoker) {
    return new ObjectGroupSnapshotSubscriber(
        sessionLanes, sendObjectGroupSnapshot, registry, subscriptionRevoker);
  }

  /**
   * The announcements of a source must deliver in the order the processor made them. The listener
   * hands them off its Redis I/O thread to a dispatch lane keyed by source, on virtual threads.
   */
  @Bean
  OrderedRedisListenerRegistration objectGroupAnnouncementsListener(
      ObjectMapper objectMapper, DeliverObjectGroupChanges deliverObjectGroupChanges) {
    var dispatchLane =
        new OrderedLane(
            new VirtualThreadTaskExecutor("ws-object-group-dispatch-"),
            MAX_ANNOUNCEMENTS_WAITING_PER_SOURCE);
    return new OrderedRedisListenerRegistration(
        new ObjectGroupAnnouncementsListener(objectMapper, dispatchLane, deliverObjectGroupChanges),
        new ChannelTopic(CacheChannel.OBJECT_GROUP_CHANGES.name()));
  }
}
