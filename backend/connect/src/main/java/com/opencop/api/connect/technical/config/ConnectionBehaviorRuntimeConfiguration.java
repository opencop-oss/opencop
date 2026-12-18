// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.config;

import com.opencop.api.connect.business.policy.CapabilityTimeLimitPolicy;
import com.opencop.api.connect.technical.gateway.capability.CapabilityInvocation;
import com.opencop.api.connect.technical.gateway.resource.ConnectionResourceSupport;
import com.opencop.api.connect.technical.gateway.socket.ConnectionBehaviorRuntime;
import com.opencop.api.connect.technical.gateway.socket.OnConnectActionSupport;
import com.opencop.api.connect.technical.gateway.task.ConnectionTaskLanes;
import com.opencop.core.sdk.ports.integration.connection.behavior.ConnectionBehaviorContribution;
import com.opencop.core.sdk.ports.integration.connection.behavior.capability.ConnectionTaskHandler;
import com.opencop.core.sdk.ports.integration.connection.behavior.capability.OnConnectAction;
import java.time.Clock;
import java.time.Duration;
import java.util.Optional;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Application-owned resources for executing compiled connection behavior plans. */
@Configuration(proxyBeanMethods = false)
public class ConnectionBehaviorRuntimeConfiguration {

  private static final Logger log =
      LoggerFactory.getLogger(ConnectionBehaviorRuntimeConfiguration.class);

  static final String TIMING_SCHEDULER_BEAN = "connectionBehaviorTimingScheduler";
  static final String BEHAVIOR_EXECUTOR_BEAN = "connectionBehaviorExecutor";

  private static final String ACTION_TIMEOUT =
      "opencop.connect.behavior.action-timeout (OPENCOP_CONNECT_BEHAVIOR_ACTION_TIMEOUT)";
  private static final String ACTION_TIMEOUT_MAX =
      "opencop.connect.behavior.action-timeout-max (OPENCOP_CONNECT_BEHAVIOR_ACTION_TIMEOUT_MAX)";

  @Bean(name = TIMING_SCHEDULER_BEAN, destroyMethod = "shutdownNow")
  ScheduledThreadPoolExecutor connectionBehaviorTimingScheduler() {
    var scheduler =
        new ScheduledThreadPoolExecutor(
            1, Thread.ofPlatform().name("connection-behavior-timer-", 0).factory());
    scheduler.setRemoveOnCancelPolicy(true);
    return scheduler;
  }

  @Bean(name = BEHAVIOR_EXECUTOR_BEAN, destroyMethod = "shutdownNow")
  ExecutorService connectionBehaviorExecutor() {
    return Executors.newVirtualThreadPerTaskExecutor();
  }

  /**
   * Invokes on-connect actions and connection task handlers alike, with one grace to stop. Each
   * capability declaring a longer time limit than the host allows is warned about once, as it
   * starts: it runs for the host's maximum.
   */
  @Bean
  CapabilityInvocation capabilityInvocation(
      ConnectProperties connectProperties,
      ObjectProvider<ConnectionBehaviorContribution<?>> contributions) {
    var actionMaximum = connectProperties.getBehavior().getActionTimeoutMax();
    var taskMaximum = connectProperties.getTasks().getTimeLimit();
    contributions.stream()
        .forEach(
            contribution -> {
              switch (contribution) {
                case OnConnectAction<?> action ->
                    warnIfCapped(
                        "On-connect action", action.name(), action.timeLimit(), actionMaximum);
                case ConnectionTaskHandler<?, ?> handler ->
                    warnIfCapped(
                        "Connection task handler",
                        handler.name(),
                        handler.timeLimit(),
                        taskMaximum);
                default -> {
                  // Behaviours declare no time limit of their own.
                }
              }
            });
    return new CapabilityInvocation(CapabilityInvocation.GRACE);
  }

  private static void warnIfCapped(
      String capability, String name, Optional<Duration> declared, Duration maximum) {
    if (CapabilityTimeLimitPolicy.isCapped(declared, maximum)) {
      log.warn(
          "{} {} declares a time limit of {}, more than the {} allowed: it runs for at most {}",
          capability,
          name,
          declared.orElseThrow(),
          maximum,
          maximum);
    }
  }

  @Bean
  OnConnectActionSupport onConnectActionSupport(
      ConnectProperties connectProperties, CapabilityInvocation capabilityInvocation) {
    var behavior = connectProperties.getBehavior();
    var maximum = behavior.getActionTimeoutMax();
    requireValidTimeouts(behavior.getActionTimeout(), maximum);
    return new OnConnectActionSupport(behavior.getActionTimeout(), maximum, capabilityInvocation);
  }

  /** Refuses to start on timeouts an operator set wrong, naming the settings to fix. */
  private static void requireValidTimeouts(Duration timeout, Duration maximum) {
    requirePositive(timeout, ACTION_TIMEOUT);
    requirePositive(maximum, ACTION_TIMEOUT_MAX);
    if (timeout.compareTo(maximum) > 0) {
      throw new IllegalStateException(
          "%s, %s, must not exceed %s, %s"
              .formatted(ACTION_TIMEOUT, timeout, ACTION_TIMEOUT_MAX, maximum));
    }
  }

  private static void requirePositive(Duration duration, String setting) {
    if (duration == null || duration.isZero() || duration.isNegative()) {
      throw new IllegalStateException("%s must be positive, was %s".formatted(setting, duration));
    }
  }

  @Bean
  ConnectionBehaviorRuntime connectionBehaviorRuntime(
      @Qualifier(TIMING_SCHEDULER_BEAN) ScheduledThreadPoolExecutor scheduler,
      @Qualifier(BEHAVIOR_EXECUTOR_BEAN) ExecutorService behaviorExecutor,
      OnConnectActionSupport actionSupport,
      ConnectionResourceSupport resourceSupport,
      ConnectionTaskLanes connectionTaskLanes,
      Clock clock) {
    return new ConnectionBehaviorRuntime(
        scheduler, behaviorExecutor, actionSupport, resourceSupport, connectionTaskLanes, clock);
  }
}
