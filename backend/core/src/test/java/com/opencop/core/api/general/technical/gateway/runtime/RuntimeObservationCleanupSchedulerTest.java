// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.runtime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.api.general.technical.config.CoreProperties;
import com.opencop.core.sdk.ports.gateway.api.SourceRuntimeObservationMaintenance;
import com.opencop.core.sdk.technical.leadership.LeaderOnlyTickGuard;
import com.opencop.core.sdk.technical.leadership.ScriptedLeadership;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

class RuntimeObservationCleanupSchedulerTest {

  private final ScriptedLeadership leadership = new ScriptedLeadership("core");
  private final ListAppender<ILoggingEvent> appender = new ListAppender<>();
  private Logger guardLogger;
  private Level originalLevel;

  @BeforeEach
  void setUp() {
    guardLogger = (Logger) LoggerFactory.getLogger(LeaderOnlyTickGuard.class.getName());
    originalLevel = guardLogger.getLevel();
    guardLogger.setLevel(Level.INFO);
    appender.start();
    guardLogger.addAppender(appender);
  }

  @AfterEach
  void tearDown() {
    guardLogger.detachAppender(appender);
    guardLogger.setLevel(originalLevel);
    appender.stop();
    leadership.destroy();
  }

  @Test
  void scheduler_doesNotRunWhenDisabled() throws Exception {
    var maintenance = mock(SourceRuntimeObservationMaintenance.class);
    leadership.grantNextTerm();
    var properties = properties();
    properties.setEnabled(false);
    var scheduler = new RuntimeObservationCleanupScheduler(maintenance, properties, leadership);

    try {
      scheduler.start();

      Thread.sleep(100);
      verify(maintenance, never()).deleteExpiredOlderThan(any());
    } finally {
      scheduler.stop();
    }
  }

  @Test
  void scheduler_doesNotRunOnNonLeaderCore() throws Exception {
    var maintenance = mock(SourceRuntimeObservationMaintenance.class);
    var scheduler = new RuntimeObservationCleanupScheduler(maintenance, properties(), leadership);

    try {
      scheduler.start();

      Thread.sleep(100);
      verify(maintenance, never()).deleteExpiredOlderThan(any());
    } finally {
      scheduler.stop();
    }
  }

  @Test
  void scheduler_runsCleanupOnLeaderCore() {
    var maintenance = mock(SourceRuntimeObservationMaintenance.class);
    leadership.grantNextTerm();
    var scheduler = new RuntimeObservationCleanupScheduler(maintenance, properties(), leadership);

    try {
      scheduler.start();

      verify(maintenance, timeout(500).atLeastOnce()).deleteExpiredOlderThan(Duration.ofHours(24));
    } finally {
      scheduler.stop();
    }
  }

  @Test
  void scheduler_continuesAfterCleanupFailure() {
    var maintenance = mock(SourceRuntimeObservationMaintenance.class);
    doThrow(new IllegalStateException("postgres unavailable"))
        .doReturn(0)
        .when(maintenance)
        .deleteExpiredOlderThan(Duration.ofHours(24));
    leadership.grantNextTerm();
    var scheduler = new RuntimeObservationCleanupScheduler(maintenance, properties(), leadership);

    try {
      scheduler.start();

      verify(maintenance, timeout(500).atLeast(2)).deleteExpiredOlderThan(Duration.ofHours(24));
    } finally {
      scheduler.stop();
    }
  }

  @Test
  void scheduler_whileNotLeader_skipsTicksAndResumesAfterGrant() throws Exception {
    var maintenance = mock(SourceRuntimeObservationMaintenance.class);
    var scheduler = new RuntimeObservationCleanupScheduler(maintenance, properties(), leadership);

    try {
      scheduler.start();

      Thread.sleep(100);
      verify(maintenance, never()).deleteExpiredOlderThan(any());

      leadership.grantNextTerm();
      verify(maintenance, timeout(500).atLeastOnce()).deleteExpiredOlderThan(Duration.ofHours(24));

      leadership.revokeCurrentTerm();
      // A tick admitted just before the revoke may still finish; only later ticks must skip.
      Thread.sleep(50);
      clearInvocations(maintenance);
      Thread.sleep(100);
      verify(maintenance, never()).deleteExpiredOlderThan(any());
    } finally {
      scheduler.stop();
    }

    // Dozens of 10 ms ticks ran, but only the three changes were logged.
    assertThat(guardMessages("runtime observation cleanup"))
        .satisfiesExactly(
            skipping -> assertThat(skipping).startsWith("Skipping"),
            resuming -> assertThat(resuming).startsWith("Resuming"),
            skippingAgain -> assertThat(skippingAgain).startsWith("Skipping"));
  }

  private List<String> guardMessages(String work) {
    // ListAppender appends under its own monitor, so reading under it sees every appended event.
    synchronized (appender) {
      return appender.list.stream()
          .filter(event -> event.getLevel() == Level.INFO)
          .map(ILoggingEvent::getFormattedMessage)
          .filter(message -> message.contains(work))
          .toList();
    }
  }

  private static CoreProperties.RuntimeObservationCleanup properties() {
    var properties = new CoreProperties.RuntimeObservationCleanup();
    properties.setInitialDelay(Duration.ZERO);
    properties.setInterval(Duration.ofMillis(10));
    properties.setRetention(Duration.ofHours(24));
    return properties;
  }
}
