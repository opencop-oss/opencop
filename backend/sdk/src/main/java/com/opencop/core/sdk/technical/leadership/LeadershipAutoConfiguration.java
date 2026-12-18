// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import com.opencop.core.sdk.technical.leadership.kubernetes.LeaseLeadership;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Clock;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

/**
 * One leadership coordinator per service, active only when {@code opencop.leadership.role} is set.
 *
 * <p>{@code opencop.leadership.mode} selects static or Lease leadership explicitly (default {@code
 * static}); it is never detected from the environment or replica count. A {@link MeterRegistry} is
 * required so leadership never runs without telemetry. An application that defines its own {@link
 * LeadershipCoordinator} replaces this one.
 */
@AutoConfiguration
@ConditionalOnProperty(prefix = "opencop.leadership", name = "role")
@EnableConfigurationProperties(LeadershipProperties.class)
public class LeadershipAutoConfiguration {

  // Declared as the abstract class so Spring knows before instantiation that the bean is both a
  // LeadershipCoordinator and a SmartLifecycle (plus DisposableBean for resources left at close).
  @Bean
  @ConditionalOnMissingBean(LeadershipCoordinator.class)
  AbstractLeadershipCoordinator leadershipCoordinator(
      LeadershipProperties properties, MeterRegistry meterRegistry) {
    var role = properties.role();
    var clock = Clock.systemUTC();
    return switch (properties.mode()) {
      case STATIC -> new StaticLeadership(role, meterRegistry, clock);
      case KUBERNETES ->
          LeaseLeadership.create(role, properties.kubernetes(), meterRegistry, clock);
    };
  }
}
