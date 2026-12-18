// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.capability;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.Stopped;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.Threw;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.TimedOut;
import java.io.IOException;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

class CapabilityFailuresTest {

  private static final UUID SOURCE_ID = UUID.fromString("3b9d2c1e-7f4a-4e6b-9c8d-2a1b0c9d8e7f");
  private static final String NAME = "fetch";
  private static final String CALL = "on-connect action fetch";
  private static final String CONNECTION = "Connection " + SOURCE_ID + " ";

  private final Logger logger = (Logger) LoggerFactory.getLogger(CapabilityFailuresTest.class);
  private final CapabilityFailures failures = new CapabilityFailures(logger);
  private final ListAppender<ILoggingEvent> appender = new ListAppender<>();

  @BeforeEach
  void attach() {
    logger.setLevel(Level.DEBUG);
    appender.start();
    logger.addAppender(appender);
  }

  @AfterEach
  void detach() {
    logger.detachAppender(appender);
    appender.stop();
    logger.setLevel(null);
  }

  /** A timeout counts as failing, so the capability's next success is logged as its recovery. */
  @Test
  void aCapabilityThatTimedOutLogsWhenItSucceedsAgain() {
    failures.report(SOURCE_ID, NAME, CALL, new TimedOut(Duration.ofSeconds(5), false));
    failures.report(SOURCE_ID, NAME, CALL, InvocationOutcome.RETURNED);

    assertThat(appender.list)
        .extracting(ILoggingEvent::getLevel, ILoggingEvent::getFormattedMessage)
        .containsExactly(
            tuple(Level.WARN, CONNECTION + CALL + " timed out after PT5S"),
            tuple(Level.INFO, CONNECTION + CALL + " succeeded again"));
  }

  @Test
  void aCapabilityFailingTheSameWayAgainLogsItsStackTraceOnce() {
    failures.report(SOURCE_ID, NAME, CALL, new Threw(new IOException("refused")));
    failures.report(SOURCE_ID, NAME, CALL, new Threw(new IOException("refused again")));

    assertThat(appender.list)
        .extracting(ILoggingEvent::getFormattedMessage, event -> event.getThrowableProxy() != null)
        .containsExactly(
            tuple(CONNECTION + CALL + " failed", true),
            tuple(CONNECTION + CALL + " failed again: java.io.IOException: refused again", false));
  }

  /** Cleared quietly, by a caller logging its successes itself, a failure is new again after. */
  @Test
  void aClearedFailureLogsNothingAndTheNextIsNewAgain() {
    failures.report(SOURCE_ID, NAME, CALL, new Threw(new IOException("refused")));
    failures.clear(SOURCE_ID, NAME);
    failures.report(SOURCE_ID, NAME, CALL, new Threw(new IOException("refused")));

    assertThat(appender.list)
        .extracting(ILoggingEvent::getFormattedMessage, event -> event.getThrowableProxy() != null)
        .containsExactly(
            tuple(CONNECTION + CALL + " failed", true), tuple(CONNECTION + CALL + " failed", true));
  }

  @Test
  void aCapabilityIgnoringItsInterruptionIsWarnedAbout() {
    failures.report(SOURCE_ID, NAME, CALL, new TimedOut(Duration.ofSeconds(5), true));
    failures.report(SOURCE_ID, NAME, CALL, new Stopped(true));
    failures.report(SOURCE_ID, NAME, CALL, new Stopped(false));

    assertThat(appender.list)
        .extracting(ILoggingEvent::getLevel, ILoggingEvent::getFormattedMessage)
        .containsExactly(
            tuple(
                Level.WARN,
                CONNECTION
                    + CALL
                    + " timed out after PT5S and ignored its interruption; it can no longer act"
                    + " through the host"),
            tuple(
                Level.WARN,
                CONNECTION
                    + CALL
                    + " ignored being stopped; it can no longer act through the host"),
            tuple(Level.DEBUG, CONNECTION + CALL + " was stopped"));
  }

  @Test
  void aForgottenConnectionLogsItsNextFailureWithItsStackTraceAgain() {
    failures.report(SOURCE_ID, NAME, CALL, new Threw(new IOException("refused")));
    failures.forget(SOURCE_ID);
    failures.report(SOURCE_ID, NAME, CALL, new Threw(new IOException("refused")));

    assertThat(appender.list)
        .allSatisfy(event -> assertThat(event.getThrowableProxy()).isNotNull());
  }
}
