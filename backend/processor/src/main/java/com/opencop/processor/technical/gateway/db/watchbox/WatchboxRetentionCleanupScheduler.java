// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.gateway.db.watchbox;

import com.opencop.core.sdk.technical.leadership.LeaderOnlyTickGuard;
import com.opencop.core.sdk.technical.leadership.LeadershipCoordinator;
import com.opencop.processor.technical.observability.ProcessorMetrics;
import io.micrometer.core.instrument.Tags;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.ToIntFunction;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Leader-only, age-based batched retention cleanup for a watchbox runtime table. The watchbox
 * tables have no partition drops, so a bounded batched delete bounds their growth; the tick bound
 * keeps a large backlog from monopolizing the connection, and the bound-exhausted counter is the
 * backlog alarm. One instance per table, wired in {@code WatchboxStateConfig}.
 *
 * <p>The executor always runs; a tick deletes only while this Processor leads (see {@code
 * LeadershipCoordinator}). Leadership is checked again before every further delete batch and before
 * the in-memory companion prune, so a revoke stops a multi-batch tick at the next batch boundary
 * and the new leader carries on from there.
 */
public class WatchboxRetentionCleanupScheduler {

  /** Deletes rows aged past {@code cutoff}, at most {@code batchSize}; returns rows deleted. */
  @FunctionalInterface
  public interface ExpiredBatchDelete {
    int delete(Instant cutoff, int batchSize);
  }

  /** Static snapshot of the owning properties object's GC shape. */
  public record Settings(
      boolean enabled,
      Duration interval,
      Duration initialDelay,
      int batchSize,
      int maxBatchesPerTick,
      Duration retention) {}

  private static final Logger log =
      LoggerFactory.getLogger(WatchboxRetentionCleanupScheduler.class);

  private final String subject;
  private final Settings settings;
  private final ExpiredBatchDelete delete;
  // Optional in-memory companion prune (the transition-state arm's churn-breaker scopes);
  // null means the table has no in-memory companion.
  private final ToIntFunction<Instant> postSweep;
  private final String metricPrefix;
  private final LeaderOnlyTickGuard leaderTicks;
  private final Clock clock;
  private final ProcessorMetrics metrics;
  private final ScheduledExecutorService executor;

  public WatchboxRetentionCleanupScheduler(
      String subject,
      Settings settings,
      ExpiredBatchDelete delete,
      String metricPrefix,
      LeadershipCoordinator leadership,
      Clock clock,
      ProcessorMetrics metrics) {
    this(subject, settings, delete, null, metricPrefix, leadership, clock, metrics);
  }

  public WatchboxRetentionCleanupScheduler(
      String subject,
      Settings settings,
      ExpiredBatchDelete delete,
      ToIntFunction<Instant> postSweep,
      String metricPrefix,
      LeadershipCoordinator leadership,
      Clock clock,
      ProcessorMetrics metrics) {
    this.subject = subject;
    this.settings = settings;
    this.delete = delete;
    this.postSweep = postSweep;
    this.metricPrefix = metricPrefix;
    this.leaderTicks = new LeaderOnlyTickGuard(leadership, "watchbox " + subject + " cleanup");
    this.clock = clock;
    this.metrics = metrics;
    this.executor =
        Executors.newSingleThreadScheduledExecutor(
            runnable -> {
              var thread = new Thread(runnable, "WatchboxCleanup-" + subject);
              thread.setDaemon(true);
              return thread;
            });
  }

  @PostConstruct
  public void start() {
    if (!settings.enabled()) {
      log.info("Watchbox {} cleanup is disabled", subject);
      return;
    }
    // Always scheduled: each tick checks leadership, so a Processor that gains leadership later
    // resumes this cleanup without a restart.
    log.info(
        "Starting watchbox {} cleanup every {} after initial delay {}",
        subject,
        settings.interval(),
        settings.initialDelay());
    executor.scheduleWithFixedDelay(
        this::safeTick,
        settings.initialDelay().toMillis(),
        settings.interval().toMillis(),
        TimeUnit.MILLISECONDS);
  }

  @PreDestroy
  public void stop() {
    executor.shutdownNow();
  }

  void tick() {
    if (!settings.enabled() || !leaderTicks.admitTick()) {
      return;
    }
    var startedAt = clock.instant();
    var cutoff = startedAt.minus(settings.retention());
    var sweep = deleteExpiredBatches(cutoff);
    var deletedRows = sweep.deletedRows();
    // The companion prune touches only this process's memory, but it is part of this leader-only
    // tick, so it is skipped once leadership has ended.
    var pruned = postSweep == null || !leaderTicks.admitTick() ? 0 : postSweep.applyAsInt(cutoff);
    if (postSweep != null && (deletedRows > 0 || pruned > 0)) {
      log.info(
          "Watchbox {} cleanup deleted {} rows and pruned {} idle scopes",
          subject,
          deletedRows,
          pruned);
    } else if (deletedRows > 0) {
      log.info("Watchbox {} cleanup deleted {} rows", subject, deletedRows);
    }
    if (deletedRows > 0) {
      metrics.incrementCounter(metricPrefix + ".deleted_rows", Tags.empty(), deletedRows);
    }
    if (sweep.boundExhausted()) {
      // A burst of these right after a fleet reset (watchbox feature re-enable /
      // bumpAllActiveConfigEpochs) is the expected drain of the stranded generation, not organic
      // backlog: the reset freezes the prior generation's timestamps together, so one retention
      // window later the whole generation becomes eligible in a single wave. That wave clears in
      // roughly (generation rows) / (batchSize x maxBatchesPerTick) ticks; a burst outliving that
      // horizon is a real backlog signal.
      metrics.incrementCounter(metricPrefix + ".bound_exhausted", Tags.empty());
      log.warn(
          "Watchbox {} cleanup exhausted its tick bound after deleting {} rows ({} batches of {})",
          subject,
          deletedRows,
          settings.maxBatchesPerTick(),
          settings.batchSize());
    }
    metrics.recordTimer(
        metricPrefix + ".tick.duration",
        Tags.empty(),
        Duration.between(startedAt, clock.instant()));
  }

  // Stops at the next batch boundary once leadership ends, so a revoked Processor deletes at most
  // the batch it had already started. A tick stopped this way never reports the bound exhausted.
  private Sweep deleteExpiredBatches(Instant cutoff) {
    var deletedRows = 0;
    var boundExhausted = false;
    for (int batch = 0; batch < settings.maxBatchesPerTick(); batch++) {
      if (batch > 0 && !leaderTicks.admitTick()) {
        break;
      }
      var deleted = delete.delete(cutoff, settings.batchSize());
      deletedRows += deleted;
      if (deleted < settings.batchSize()) {
        break;
      }
      boundExhausted = batch + 1 == settings.maxBatchesPerTick();
    }
    return new Sweep(deletedRows, boundExhausted);
  }

  private void safeTick() {
    try {
      tick();
    } catch (Exception exception) {
      log.warn("Watchbox {} cleanup tick failed: {}", subject, exception.getMessage(), exception);
    }
  }

  /** Rows one tick deleted, and whether it used its whole batch bound. */
  private record Sweep(int deletedRows, boolean boundExhausted) {}
}
