// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import static org.assertj.core.api.Assertions.assertThat;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

class LeaderOnlyTickGuardTest {

  private final ScriptedLeadership leadership = new ScriptedLeadership("core");
  private final LeaderOnlyTickGuard guard =
      new LeaderOnlyTickGuard(leadership, "resource activity cleanup");
  private Logger logger;
  private Level originalLevel;
  private ListAppender<ILoggingEvent> appender;

  @BeforeEach
  void setUp() {
    logger = (Logger) LoggerFactory.getLogger(LeaderOnlyTickGuard.class.getName());
    originalLevel = logger.getLevel();
    logger.setLevel(Level.INFO);
    appender = new ListAppender<>();
    appender.start();
    logger.addAppender(appender);
  }

  @AfterEach
  void tearDown() {
    logger.detachAppender(appender);
    logger.setLevel(originalLevel);
    appender.stop();
    leadership.destroy();
  }

  @Test
  void admitTick_whenLeading_admitsWithoutLogging() {
    leadership.grantNextTerm();

    assertThat(guard.admitTick()).isTrue();
    assertThat(guard.admitTick()).isTrue();
    assertThat(guard.admitTick()).isTrue();

    assertThat(appender.list).isEmpty();
  }

  @Test
  void admitTick_whileNotLeading_skipsAndLogsOnce() {
    assertThat(guard.admitTick()).isFalse();
    assertThat(guard.admitTick()).isFalse();
    assertThat(guard.admitTick()).isFalse();

    assertThat(appender.list).hasSize(1);
    var event = appender.list.getFirst();
    assertThat(event.getLevel()).isEqualTo(Level.INFO);
    assertThat(event.getFormattedMessage())
        .isEqualTo(
            "Skipping resource activity cleanup while this core instance is not the leader"
                + " (leadership WAITING, term 0)");
  }

  @Test
  void admitTick_acrossGrantAndRevoke_logsOncePerTransition() {
    assertThat(guard.admitTick()).isFalse();
    assertThat(guard.admitTick()).isFalse();
    leadership.grantNextTerm();
    assertThat(guard.admitTick()).isTrue();
    assertThat(guard.admitTick()).isTrue();
    leadership.revokeCurrentTerm();
    assertThat(guard.admitTick()).isFalse();
    assertThat(guard.admitTick()).isFalse();

    assertThat(appender.list)
        .extracting(ILoggingEvent::getFormattedMessage)
        .satisfiesExactly(
            skipping -> assertThat(skipping).startsWith("Skipping resource activity cleanup"),
            resuming ->
                assertThat(resuming)
                    .isEqualTo(
                        "Resuming resource activity cleanup: this core instance is the leader"
                            + " (leadership LEADING, term 1)"),
            skippingAgain ->
                assertThat(skippingAgain)
                    .startsWith("Skipping resource activity cleanup")
                    .contains("leadership LOST", "term 1"));
    assertThat(appender.list).extracting(ILoggingEvent::getLevel).containsOnly(Level.INFO);
  }
}
