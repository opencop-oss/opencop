// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.gateway.db.watchbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.sdk.technical.leadership.LeaderOnlyTickGuard;
import com.opencop.core.sdk.technical.leadership.ScriptedLeadership;
import com.opencop.processor.technical.observability.ProcessorMetrics;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.ToIntFunction;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

class WatchboxRetentionCleanupSchedulerTest {

  private static final Instant NOW = Instant.parse("2026-09-23T12:00:00Z");
  private static final Duration RETENTION = Duration.ofHours(1);
  private static final String PREFIX = "opencop.watchbox.test.gc";

  private final ScriptedLeadership leadership = new ScriptedLeadership("processor");
  private final SimpleMeterRegistry registry = new SimpleMeterRegistry();
  // The shared tick guard logs the admission changes under its own logger.
  private final Logger logger =
      (Logger) LoggerFactory.getLogger(LeaderOnlyTickGuard.class.getName());
  private final ListAppender<ILoggingEvent> appender = new ListAppender<>();
  private final AtomicInteger deleteCalls = new AtomicInteger();
  private final List<Instant> pruneCutoffs = new CopyOnWriteArrayList<>();
  private Level previousLevel;

  @BeforeEach
  void captureLogs() {
    appender.list = new CopyOnWriteArrayList<>();
    appender.start();
    previousLevel = logger.getLevel();
    logger.setLevel(Level.INFO);
    logger.addAppender(appender);
  }

  @AfterEach
  void release() {
    logger.detachAppender(appender);
    logger.setLevel(previousLevel);
    appender.stop();
    leadership.destroy();
    registry.close();
  }

  @Test
  void tick_whileLeading_deletesUntilPartialBatchThenPrunes() {
    leadership.grantNextTerm();
    var results = new int[] {2, 2, 1};
    var scheduler = scheduler(2, 5, (cutoff, batchSize) -> results[deleteCalls.getAndIncrement()]);

    scheduler.tick();

    assertThat(deleteCalls).hasValue(3);
    assertThat(pruneCutoffs).containsExactly(NOW.minus(RETENTION));
    assertThat(registry.counter(PREFIX + ".deleted_rows").count()).isEqualTo(5.0);
    assertThat(admissionMessages()).isEmpty();
  }

  @Test
  void tick_whenRevokedDuringBatch_stopsAtNextBatchBoundaryAndSkipsPrune() {
    leadership.grantNextTerm();
    var scheduler =
        scheduler(
            2,
            5,
            (cutoff, batchSize) -> {
              if (deleteCalls.incrementAndGet() == 1) {
                leadership.revokeCurrentTerm();
              }
              // Always a full batch: without the boundary check the tick would run all five.
              return batchSize;
            });

    scheduler.tick();

    assertThat(deleteCalls).hasValue(1);
    assertThat(pruneCutoffs).isEmpty();
    assertThat(registry.counter(PREFIX + ".deleted_rows").count()).isEqualTo(2.0);
    assertThat(registry.find(PREFIX + ".bound_exhausted").counter()).isNull();
    assertThat(admissionMessages())
        .containsExactly(
            "Skipping watchbox test cleanup while this processor instance is not the leader"
                + " (leadership LOST, term 1)");
  }

  @Test
  void tick_whenRevokedDuringFinalBatch_skipsPrune() {
    leadership.grantNextTerm();
    var scheduler =
        scheduler(
            2,
            5,
            (cutoff, batchSize) -> {
              deleteCalls.incrementAndGet();
              leadership.revokeCurrentTerm();
              // A partial batch ends the delete loop on its own.
              return 1;
            });

    scheduler.tick();

    assertThat(deleteCalls).hasValue(1);
    assertThat(pruneCutoffs).isEmpty();
    assertThat(registry.counter(PREFIX + ".deleted_rows").count()).isEqualTo(1.0);
  }

  @Test
  void tick_acrossRevokeAndGrant_logsOncePerTransition() {
    var scheduler = scheduler(2, 5, (cutoff, batchSize) -> countDelete());

    scheduler.tick();
    scheduler.tick();
    assertThat(deleteCalls).hasValue(0);
    leadership.grantNextTerm();
    scheduler.tick();
    assertThat(deleteCalls).hasValue(1);
    leadership.revokeCurrentTerm();
    scheduler.tick();
    scheduler.tick();

    assertThat(deleteCalls).hasValue(1);
    assertThat(admissionMessages())
        .containsExactly(
            "Skipping watchbox test cleanup while this processor instance is not the leader"
                + " (leadership WAITING, term 0)",
            "Resuming watchbox test cleanup: this processor instance is the leader"
                + " (leadership LEADING, term 1)",
            "Skipping watchbox test cleanup while this processor instance is not the leader"
                + " (leadership LOST, term 1)");
  }

  @Test
  void start_beforeGrant_schedulesTicksThatRunOnceGranted() throws InterruptedException {
    var scheduler = scheduler(2, 5, (cutoff, batchSize) -> countDelete());
    try {
      scheduler.start();
      Thread.sleep(100);
      assertThat(deleteCalls).hasValue(0);

      leadership.grantNextTerm();

      await().atMost(Duration.ofSeconds(5)).until(() -> deleteCalls.get() >= 1);
    } finally {
      scheduler.stop();
    }
  }

  private int countDelete() {
    deleteCalls.incrementAndGet();
    return 0;
  }

  private WatchboxRetentionCleanupScheduler scheduler(
      int batchSize,
      int maxBatchesPerTick,
      WatchboxRetentionCleanupScheduler.ExpiredBatchDelete delete) {
    ToIntFunction<Instant> prune =
        cutoff -> {
          pruneCutoffs.add(cutoff);
          return 0;
        };
    return new WatchboxRetentionCleanupScheduler(
        "test",
        new WatchboxRetentionCleanupScheduler.Settings(
            true, Duration.ofMillis(10), Duration.ZERO, batchSize, maxBatchesPerTick, RETENTION),
        delete,
        prune,
        PREFIX,
        leadership,
        Clock.fixed(NOW, ZoneOffset.UTC),
        new ProcessorMetrics(registry));
  }

  private List<String> admissionMessages() {
    return appender.list.stream()
        .map(ILoggingEvent::getFormattedMessage)
        .filter(message -> message.startsWith("Skipping ") || message.startsWith("Resuming "))
        .toList();
  }
}
