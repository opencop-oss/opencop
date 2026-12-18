// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.reconciliation;

import com.opencop.core.api.general.business.service.DataSourceAssignmentReconciler;
import com.opencop.core.api.general.technical.config.CoreProperties;
import com.opencop.core.api.general.technical.config.DataSourceStartupCoordinator;
import com.opencop.core.sdk.technical.leadership.LeaderOnlyTickGuard;
import com.opencop.core.sdk.technical.leadership.LeadershipCoordinator;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Fixed-delay scheduler for Core data-source assignment reconciliation.
 *
 * <p>The executor always runs; a tick does work only while this Core leads and, after that, only
 * once startup auto-start has resolved.
 *
 * <p>Leadership decides only which Core runs this loop. Which Connect instance owns each socket
 * source is a separate ownership problem: when Kubernetes runs several Connect replicas, assignment
 * needs an ownership mechanism of its own rather than Core leadership.
 */
public class DataSourceAssignmentReconciliationScheduler {

  private static final Logger log =
      LoggerFactory.getLogger(DataSourceAssignmentReconciliationScheduler.class);

  private final DataSourceAssignmentReconciler reconciler;
  private final CoreProperties.AssignmentReconciliation properties;
  private final DataSourceStartupCoordinator startupCoordinator;
  private final LeaderOnlyTickGuard leaderTicks;
  private final AtomicReference<DataSourceStartupCoordinator.AutoStartStatus>
      lastLoggedBlockedAutoStartStatus = new AtomicReference<>();
  private final ScheduledExecutorService executor =
      Executors.newSingleThreadScheduledExecutor(
          r -> {
            Thread thread = new Thread(r, "DataSourceAssignmentReconciler");
            thread.setDaemon(true);
            return thread;
          });

  public DataSourceAssignmentReconciliationScheduler(
      DataSourceAssignmentReconciler reconciler,
      CoreProperties.AssignmentReconciliation properties,
      DataSourceStartupCoordinator startupCoordinator,
      LeadershipCoordinator leadership) {
    this.reconciler = reconciler;
    this.properties = properties;
    this.startupCoordinator = startupCoordinator;
    this.leaderTicks = new LeaderOnlyTickGuard(leadership, "data-source assignment reconciliation");
  }

  @PostConstruct
  public void start() {
    if (!properties.isEnabled()) {
      log.info("Core data-source assignment reconciliation is disabled");
      return;
    }

    var interval = positive(properties.getInterval(), Duration.ofSeconds(15));
    var initialDelay = positiveOrZero(properties.getInitialDelay(), Duration.ofSeconds(15));
    log.info(
        "Starting Core data-source assignment reconciliation every {} after initial delay {}",
        interval,
        initialDelay);
    // Always scheduled: each tick checks leadership, so a Core that gains leadership later resumes
    // this work without a restart.
    executor.scheduleWithFixedDelay(
        this::safeReconcile, initialDelay.toMillis(), interval.toMillis(), TimeUnit.MILLISECONDS);
  }

  @PreDestroy
  public void stop() {
    executor.shutdownNow();
  }

  private void safeReconcile() {
    try {
      if (!leaderTicks.admitTick()) {
        return;
      }
      if (!startupCoordinator.isAutoStartResolved()) {
        logBlockedStartupStatus();
        return;
      }
      lastLoggedBlockedAutoStartStatus.set(null);
      reconciler.reconcileOnce();
    } catch (Exception e) {
      log.warn("Data source assignment reconciliation tick failed: {}", e.getMessage(), e);
    }
  }

  private void logBlockedStartupStatus() {
    var status = startupCoordinator.autoStartStatus();
    if (lastLoggedBlockedAutoStartStatus.getAndSet(status) != status) {
      log.info(
          "Skipping data source assignment reconciliation until startup auto-start resolves"
              + " (status: {})",
          status);
      return;
    }
    log.debug(
        "Skipping data source assignment reconciliation until startup auto-start resolves"
            + " (status: {})",
        status);
  }

  private static Duration positive(Duration value, Duration fallback) {
    if (value == null || value.isZero() || value.isNegative()) {
      return fallback;
    }
    return value;
  }

  private static Duration positiveOrZero(Duration value, Duration fallback) {
    if (value == null || value.isNegative()) {
      return fallback;
    }
    return value;
  }
}
