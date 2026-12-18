// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import static org.assertj.core.api.Assertions.assertThat;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.sdk.technical.leadership.LeadershipRole;
import com.opencop.core.sdk.technical.leadership.MutableClock;
import io.fabric8.kubernetes.client.KubernetesClientException;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

class LeaseCallFailuresTest {

  private final SimpleMeterRegistry registry = new SimpleMeterRegistry();
  private final MutableClock clock = new MutableClock(Instant.parse("2026-11-06T12:00:00Z"));
  private final LeaseCallFailures failures =
      new LeaseCallFailures(
          new LeaseMetrics(registry, new LeadershipRole("core")),
          "core",
          "opencop/opencop-core-leader",
          clock);
  private final Logger logger = (Logger) LoggerFactory.getLogger(LeaseCallFailures.class);
  private final ListAppender<ILoggingEvent> appender = new ListAppender<>();

  @BeforeEach
  void captureLogs() {
    appender.list = new CopyOnWriteArrayList<>();
    appender.start();
    logger.addAppender(appender);
  }

  @AfterEach
  void releaseLogs() {
    logger.detachAppender(appender);
    appender.stop();
  }

  @Test
  void report_countsEveryFailureAndWarnsOncePerMinutePerCallAndReason() {
    for (int i = 0; i < 5; i++) {
      failures.report(LeaseCallFailures.Call.GET, failure(403));
    }
    failures.report(LeaseCallFailures.Call.GET, failure(500));
    failures.report(LeaseCallFailures.Call.PATCH, failure(403));

    assertThat(count("get", "forbidden")).isEqualTo(5);
    assertThat(count("get", "api_error")).isEqualTo(1);
    assertThat(count("patch", "forbidden")).isEqualTo(1);
    assertThat(warnings()).hasSize(3);

    clock.advance(Duration.ofSeconds(59));
    failures.report(LeaseCallFailures.Call.GET, failure(403));
    assertThat(warnings()).as("inside the minute").hasSize(3);

    clock.advance(Duration.ofSeconds(1));
    failures.report(LeaseCallFailures.Call.GET, failure(403));
    assertThat(warnings()).as("a minute after the first").hasSize(4);
    assertThat(count("get", "forbidden")).isEqualTo(7);
  }

  @Test
  void report_namesTheLeaseCallAndReasonInTheWarning() {
    failures.report(LeaseCallFailures.Call.PATCH, failure(403));

    assertThat(warnings())
        .singleElement()
        .extracting(ILoggingEvent::getFormattedMessage)
        .asString()
        .contains("opencop/opencop-core-leader PATCH failed for role=core: forbidden (HTTP 403");
  }

  @Test
  void report_ignoresAConflict() {
    failures.report(LeaseCallFailures.Call.PATCH, failure(409));

    assertThat(registry.find(LeaseMetrics.LEASE_CALL_FAILURES).counter()).isNull();
    assertThat(warnings()).isEmpty();
  }

  private static KubernetesClientException failure(int code) {
    return new KubernetesClientException("scripted failure", code, null);
  }

  private double count(String call, String reason) {
    var counter =
        registry
            .find(LeaseMetrics.LEASE_CALL_FAILURES)
            .tags("role", "core", "mode", "kubernetes", "call", call, "reason", reason)
            .counter();
    return counter == null ? 0 : counter.count();
  }

  private java.util.List<ILoggingEvent> warnings() {
    return appender.list.stream().filter(event -> event.getLevel() == Level.WARN).toList();
  }
}
