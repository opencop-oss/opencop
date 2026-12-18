// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.media;

import com.opencop.core.api.general.ports.usecase.media.DirectMediaUpload;
import com.opencop.core.api.general.technical.config.CoreProperties;
import com.opencop.core.sdk.technical.leadership.LeaderOnlyTickGuard;
import com.opencop.core.sdk.technical.leadership.LeadershipCoordinator;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Fixed-delay scheduler for deleting attachment uploads that were started but never completed. */
public class AbandonedUploadCleanupScheduler {

  private static final Logger log = LoggerFactory.getLogger(AbandonedUploadCleanupScheduler.class);

  /** Per tick; a backlog drains over later ticks. */
  static final int BATCH_SIZE = 500;

  private final DirectMediaUpload directMediaUpload;
  private final CoreProperties.AbandonedUploadCleanup properties;
  private final LeaderOnlyTickGuard leaderTicks;
  private final ScheduledExecutorService executor =
      Executors.newSingleThreadScheduledExecutor(
          r -> {
            var thread = new Thread(r, "AbandonedUploadCleanup");
            thread.setDaemon(true);
            return thread;
          });

  public AbandonedUploadCleanupScheduler(
      DirectMediaUpload directMediaUpload,
      CoreProperties.AbandonedUploadCleanup properties,
      LeadershipCoordinator leadership) {
    this.directMediaUpload = directMediaUpload;
    this.properties = properties;
    this.leaderTicks = new LeaderOnlyTickGuard(leadership, "Abandoned upload cleanup");
  }

  @PostConstruct
  public void start() {
    if (!properties.isEnabled()) {
      log.info("Abandoned upload cleanup is disabled");
      return;
    }

    var interval = positive(properties.getInterval(), Duration.ofHours(1));
    var initialDelay = positiveOrZero(properties.getInitialDelay(), Duration.ofMinutes(10));
    log.info(
        "Starting abandoned upload cleanup every {} after initial delay {}",
        interval,
        initialDelay);
    // Always scheduled: each tick checks leadership, so a Core that gains leadership later resumes
    // this work without a restart.
    executor.scheduleWithFixedDelay(
        this::safeCleanup, initialDelay.toMillis(), interval.toMillis(), TimeUnit.MILLISECONDS);
  }

  @PreDestroy
  public void stop() {
    executor.shutdownNow();
  }

  void safeCleanup() {
    try {
      if (!leaderTicks.admitTick()) {
        return;
      }
      var retention = positive(properties.getRetention(), Duration.ofHours(24));
      var deleted = directMediaUpload.deleteAbandoned(retention, BATCH_SIZE);
      if (deleted > 0) {
        log.info("Deleted {} abandoned attachment uploads", deleted);
      }
    } catch (Exception e) {
      log.warn("Abandoned upload cleanup tick failed: {}", e.getMessage(), e);
    }
  }

  private static Duration positive(Duration value, Duration fallback) {
    return value == null || value.isZero() || value.isNegative() ? fallback : value;
  }

  private static Duration positiveOrZero(Duration value, Duration fallback) {
    return value == null || value.isNegative() ? fallback : value;
  }
}
