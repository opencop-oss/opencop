// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.gateway.cache.repair;

import com.opencop.core.sdk.technical.gateway.cache.redis.RedisGeoDirectoryRepair;
import com.opencop.core.sdk.technical.leadership.LeadershipCoordinator;
import com.opencop.core.sdk.technical.leadership.LeadershipGrant;
import com.opencop.core.sdk.technical.leadership.LeadershipListener;
import com.opencop.core.sdk.technical.leadership.LeadershipRevocation;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Objects;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.event.Level;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.context.SmartLifecycle;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.support.CronTrigger;

/**
 * One completion-based cron task; the dedicated worker owns each pass and its progress.
 *
 * <p>Directory repair is leader-only work. The cron is scheduled whether or not this WebSocket
 * leads; each pass checks leadership when it starts and is skipped otherwise. A same-term revoke
 * interrupts its pass, which ends as {@code CANCELLED} through the interrupt path shutdown also
 * uses, and leaves the schedule in place for whichever instance leads at the next pass.
 */
public final class GeoDirectoryRepairJob
    implements SmartLifecycle, DisposableBean, LeadershipListener {
  private static final Logger log = LoggerFactory.getLogger(GeoDirectoryRepairJob.class);
  private static final String PREFIX = "opencop_geo_directory_repair_";
  private final RedisGeoDirectoryRepair repair;
  private final GeoDirectoryRepairProperties properties;
  private final LeadershipCoordinator leadership;
  private final TaskScheduler scheduler;
  private final MeterRegistry metrics;
  // Zero means no successful pass in this process; the gauge resets on restart.
  private final AtomicLong lastSuccess = new AtomicLong();
  private final Object passLock = new Object();
  // The term and worker thread for the current pass, null between passes. Guarded by passLock.
  private PassOwnership passOwnership;
  // Guarded by passLock. Starts ADMITTED so an admitted first pass logs nothing extra.
  private Admission lastAdmission = Admission.ADMITTED;
  private ScheduledFuture<?> task;
  private volatile boolean running;

  public GeoDirectoryRepairJob(
      RedisGeoDirectoryRepair repair,
      GeoDirectoryRepairProperties properties,
      LeadershipCoordinator leadership,
      TaskScheduler scheduler,
      MeterRegistry metrics) {
    this.repair = repair;
    this.properties = properties;
    this.leadership = Objects.requireNonNull(leadership, "leadership");
    this.scheduler = scheduler;
    this.metrics = metrics;
    metrics.gauge(PREFIX + "last_success_timestamp_seconds", lastSuccess);
  }

  @Override
  public synchronized void start() {
    if (running) {
      return;
    }
    if ("-".equals(properties.cron())) {
      log.info("Geo directory repair scheduling: status=DISABLED");
      return;
    }
    // Always scheduled: each pass checks leadership when it starts, so a WebSocket that gains
    // leadership later repairs on its next scheduled pass without a restart.
    task =
        scheduler.schedule(
            this::run, new CronTrigger(properties.cron(), ZoneId.of(properties.zone())));
    running = true;
    log.info("Geo directory repair scheduling: status=SCHEDULED");
  }

  private enum Outcome {
    COMPLETE,
    TOPOLOGY_CHANGED,
    FAILED,
    CANCELLED
  }

  private enum Admission {
    ADMITTED,
    SKIPPED
  }

  private record PassOwnership(int term, Thread thread) {}

  void run() {
    if (!beginPassWhileLeading()) {
      return;
    }
    try {
      repairPass();
    } finally {
      synchronized (passLock) {
        if (passOwnership != null && passOwnership.thread() == Thread.currentThread()) {
          passOwnership = null;
        }
      }
    }
  }

  @Override
  public void onGranted(LeadershipGrant grant) {
    // Nothing to start: the cron stays scheduled and the next pass checks leadership itself.
  }

  @Override
  public void onRevoked(LeadershipRevocation revocation) {
    synchronized (passLock) {
      var pass = passOwnership;
      if (pass == null || pass.term() != revocation.term()) {
        return;
      }
      log.info(
          "Geo directory repair: leadership revoked (term {}, {}); cancelling the pass in progress",
          revocation.term(),
          revocation.reason());
      // The same interrupt stop() delivers through task.cancel(true), aimed at this pass only so
      // the cron schedule stays in place. The repair ends CANCELLED at its next interruptible
      // point.
      pass.thread().interrupt();
    }
  }

  // Under the lock onRevoked takes: a revoke either finds this pass registered and interrupts it,
  // or this pass sees the revoke here and never starts. That pairing of the check with the pass
  // registration is why this job keeps its own admission check instead of the sdk's
  // LeaderOnlyTickGuard, which only checks leadership.
  private boolean beginPassWhileLeading() {
    synchronized (passLock) {
      // isLeading reads state and term as one observation, so a pass is admitted only under the
      // term it records. A new grant between these two reads skips this pass; it never admits it
      // under the wrong term. The coordinator monitor taken here never calls back into this job.
      var term = leadership.term();
      var admission = leadership.isLeading(term) ? Admission.ADMITTED : Admission.SKIPPED;
      if (admission != lastAdmission) {
        lastAdmission = admission;
        // A switch expression, so a new Admission constant fails the build here.
        var transition =
            switch (admission) {
              case SKIPPED ->
                  "Geo directory repair paused: this WebSocket is not the leader"
                      + " (leadership {}, term {})";
              case ADMITTED ->
                  "Geo directory repair resumed: this WebSocket leads again"
                      + " (leadership {}, term {})";
            };
        log.info(transition, leadership.state(), term); // for the log only, not a snapshot
      }
      if (admission == Admission.SKIPPED) {
        return false;
      }
      passOwnership = new PassOwnership(term, Thread.currentThread());
      return true;
    }
  }

  private void repairPass() {
    var progress = new RedisGeoDirectoryRepair.Progress();
    var start = System.nanoTime();
    var outcome = Outcome.FAILED;
    var failureType = "none";
    log.info("Geo directory repair started");
    try {
      outcome =
          switch (repair.repair(
              properties.scanCount(),
              properties.registrationBatchSize(),
              () -> TimeUnit.NANOSECONDS.sleep(properties.scanPause().toNanos()),
              progress)) {
            case COMPLETE -> Outcome.COMPLETE;
            case TOPOLOGY_CHANGED -> Outcome.TOPOLOGY_CHANGED;
          };
      if (outcome == Outcome.COMPLETE) {
        lastSuccess.set(Instant.now().getEpochSecond());
      }
    } catch (InterruptedException exception) {
      outcome = Outcome.CANCELLED;
      failureType = exception.getClass().getName();
      Thread.currentThread().interrupt();
    } catch (RuntimeException exception) {
      // Redis messages and causes may contain keys, addresses, or values. Log only the type.
      failureType = exception.getClass().getName();
      outcome = Outcome.FAILED;
    } finally {
      var elapsed = System.nanoTime() - start;
      metrics
          .timer(PREFIX + "duration_seconds", "outcome", outcome.name())
          .record(elapsed, TimeUnit.NANOSECONDS);
      metrics.counter(PREFIX + "scan_requests_total").increment(progress.scans());
      metrics.counter(PREFIX + "restored_members_total").increment(progress.restored());
      metrics.counter(PREFIX + "malformed_markers_total").increment(progress.malformed());
      switch (outcome) {
        case COMPLETE ->
            log.info(
                "Geo directory repair complete: scans={}, restored={}, malformed={}, durationMs={}",
                progress.scans(),
                progress.restored(),
                progress.malformed(),
                TimeUnit.NANOSECONDS.toMillis(elapsed));
        // Cancelled by a leadership revoke or by shutdown: expected, so not a warning.
        case CANCELLED -> logIncomplete(Level.INFO, outcome, progress, failureType, elapsed);
        case FAILED, TOPOLOGY_CHANGED ->
            logIncomplete(Level.WARN, outcome, progress, failureType, elapsed);
      }
    }
  }

  private static void logIncomplete(
      Level level,
      Outcome outcome,
      RedisGeoDirectoryRepair.Progress progress,
      String failureType,
      long elapsedNanos) {
    log.atLevel(level)
        .log(
            "Geo directory repair incomplete: outcome={}, stage={}, failureType={}, scans={},"
                + " restored={}, malformed={}, durationMs={}",
            outcome,
            progress.stage(),
            failureType,
            progress.scans(),
            progress.restored(),
            progress.malformed(),
            TimeUnit.NANOSECONDS.toMillis(elapsedNanos));
  }

  @Override
  public synchronized void stop() {
    if (task != null) task.cancel(true);
    running = false;
  }

  @Override
  public boolean isRunning() {
    return running;
  }

  @Override
  public int getPhase() {
    // Stop before ThreadPoolTaskScheduler (MAX_VALUE / 2) and the Redis factory.
    return Integer.MAX_VALUE;
  }

  @Override
  public void destroy() {
    stop();
  }
}
