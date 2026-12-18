// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.spring.config;

import com.opencop.websocket.technical.concurrent.OrderedLane;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.task.VirtualThreadTaskExecutor;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

@Configuration(proxyBeanMethods = false)
public class WebSocketSchedulers {

  /**
   * How many tasks a session's lane may hold, the running one included: seconds of a busy session's
   * Object Group traffic. A session that falls this far behind has its subscription ended rather
   * than its lane grow.
   */
  private static final int MAX_TASKS_PER_SESSION = 1_000;

  @Bean("wsAuthExpiryScheduler")
  ThreadPoolTaskScheduler wsAuthExpiryScheduler() {
    return taskScheduler("ws-auth-expiry-");
  }

  @Bean("wsHeartbeatExpiryScheduler")
  ThreadPoolTaskScheduler wsHeartbeatExpiryScheduler() {
    var scheduler = taskScheduler("ws-heartbeat-expiry-");
    scheduler.setRemoveOnCancelPolicy(true);
    return scheduler;
  }

  @Bean("wsHeartbeatScheduler")
  ThreadPoolTaskScheduler wsHeartbeatScheduler() {
    return taskScheduler("ws-heartbeat-");
  }

  /**
   * The lanes of the websocket sessions, keyed by session: each task runs on a virtual thread of
   * its own, so a session has its own thread while it has work, and none waits for a shared pool.
   */
  @Bean
  OrderedLane orderedLane() {
    return new OrderedLane(
        new VirtualThreadTaskExecutor("ws-session-lane-"), MAX_TASKS_PER_SESSION);
  }

  private static ThreadPoolTaskScheduler taskScheduler(String threadNamePrefix) {
    var scheduler = new ThreadPoolTaskScheduler();
    scheduler.setPoolSize(1);
    scheduler.setThreadNamePrefix(threadNamePrefix);
    return scheduler;
  }
}
