// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.config;

import com.opencop.core.api.general.ports.usecase.connection.byod.ByodReconciliation;
import com.opencop.core.api.general.ports.usecase.source.DataSourceAutoStart;
import com.opencop.core.api.general.technical.leadership.LeaderStartupWork;
import com.opencop.core.sdk.ports.gateway.api.ConnectInstanceResolver;
import com.opencop.core.sdk.technical.leadership.LeadershipCoordinator;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Wires Core's leader startup work: BYOD reconciliation and data-source auto-start are attempted
 * once per process, once this Core has handled a current leadership grant and its {@code
 * ApplicationRunner}s have finished ({@link LeaderStartupWork}).
 *
 * <p>Static leadership (Compose, the default) grants during startup, so the work runs from the
 * leader startup runner below, before the application reports ready, and a reconciliation exception
 * fails startup as an {@code ApplicationRunner} failure would. Kubernetes Lease leadership grants
 * whenever this Core first acquires the Lease, usually while it already serves. {@link
 * DataSourceStartupCoordinator} lets the assignment reconciler wait until auto-start resolves.
 */
@Configuration
@EnableConfigurationProperties(CoreProperties.class)
public class DataSourceAutoStartConfig {

  @Bean
  DataSourceStartupCoordinator dataSourceStartupCoordinator() {
    return new DataSourceStartupCoordinator();
  }

  @Bean
  LeaderStartupWork leaderStartupWork(
      ByodReconciliation byodReconciliationService,
      DataSourceAutoStart autoStartService,
      CoreProperties coreProperties,
      ConnectInstanceResolver connectInstanceResolver,
      DataSourceStartupCoordinator startupCoordinator,
      LeadershipCoordinator leadershipCoordinator,
      MeterRegistry meterRegistry) {
    var work =
        new LeaderStartupWork(
            byodReconciliationService,
            autoStartService,
            coreProperties.getAutoStartEnabledDataSourcesOnStartup(),
            connectInstanceResolver,
            startupCoordinator,
            leadershipCoordinator,
            meterRegistry);
    // Registered while the context is still being built, before any coordinator can grant, so this
    // listener always sees the first grant in the process.
    leadershipCoordinator.addListener(work);
    return work;
  }

  /**
   * Tells the leader startup work that Core's other {@code ApplicationRunner}s have finished, and
   * runs the work on this thread when a current grant is already recorded. Deliberately left
   * unordered: an unordered runner has the lowest precedence, so it runs after every runner with an
   * explicit order, notably {@code IntegrationCatalogSynchronizer} ({@code HIGHEST_PRECEDENCE});
   * Spring Boot runs runners of equal order in no defined sequence, so relative to other unordered
   * runners the order is unspecified.
   */
  @Bean
  ApplicationRunner leaderStartupWorkRunner(LeaderStartupWork leaderStartupWork) {
    return _ -> leaderStartupWork.applicationRunnersFinished();
  }
}
