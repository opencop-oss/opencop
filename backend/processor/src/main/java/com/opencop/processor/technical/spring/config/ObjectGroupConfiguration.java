// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.spring.config;

import com.opencop.core.sdk.model.cache.CacheChannel;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.core.sdk.ports.gateway.cache.CachePublisher;
import com.opencop.core.sdk.technical.gateway.cache.redis.RedisPublisher;
import com.opencop.processor.business.usecase.objectgroup.GroupChangeRecorder;
import com.opencop.processor.ports.gateway.objectgroup.ObjectGroupMembershipStore;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.core.StringRedisTemplate;
import tools.jackson.databind.ObjectMapper;

/** Recording Object Group Memberships, and announcing what changed. */
@Configuration(proxyBeanMethods = false)
public class ObjectGroupConfiguration {

  @Bean
  GroupChangeRecorder groupChangeRecorder(
      ObjectGroupMembershipStore objectGroupMembershipStore,
      CachePublisher<ObjectGroupAnnouncement> objectGroupAnnouncementsPublisher) {
    return new GroupChangeRecorder(objectGroupMembershipStore, objectGroupAnnouncementsPublisher);
  }

  @Bean
  CachePublisher<ObjectGroupAnnouncement> objectGroupAnnouncementsPublisher(
      ObjectMapper om, StringRedisTemplate template) {
    return new RedisPublisher<>(om, CacheChannel.OBJECT_GROUP_CHANGES, template);
  }
}
