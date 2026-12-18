// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class ConnectPropertiesTest {

  private final ApplicationContextRunner contextRunner =
      new ApplicationContextRunner().withUserConfiguration(PropertiesTestConfig.class);

  @Test
  void theTaskDefaultsBindAndStart() {
    contextRunner.run(
        context -> {
          assertThat(context).hasNotFailed();
          var tasks = context.getBean(ConnectProperties.class).getTasks();
          assertThat(tasks.getSweepInterval()).isEqualTo(Duration.ofSeconds(30));
          assertThat(tasks.getTimeLimit()).isEqualTo(Duration.ofMinutes(15));
          assertThat(tasks.getMaxAttempts()).isEqualTo(5);
          assertThat(tasks.getBackoffBase()).isEqualTo(Duration.ofSeconds(30));
          assertThat(tasks.getBackoffMax()).isEqualTo(Duration.ofMinutes(10));
          assertThat(tasks.getPerConnection()).isEqualTo(2);
          assertThat(tasks.getPerInstance()).isEqualTo(16);
          assertThat(tasks.getClaimMargin()).isEqualTo(Duration.ofMinutes(1));
          assertThat(tasks.getSendTimeout()).isEqualTo(Duration.ofSeconds(30));
        });
  }

  @Test
  void theLowestValuesTasksRunWithStart() {
    contextRunner
        .withPropertyValues(
            "opencop.connect.tasks.max-attempts=1",
            "opencop.connect.tasks.per-connection=1",
            "opencop.connect.tasks.per-instance=1",
            "opencop.connect.tasks.backoff-base=1s",
            "opencop.connect.tasks.backoff-max=1s",
            "opencop.connect.tasks.claim-margin=15s")
        .run(
            context -> {
              assertThat(context).hasNotFailed();
              var tasks = context.getBean(ConnectProperties.class).getTasks();
              assertThat(tasks.getMaxAttempts()).isEqualTo(1);
              assertThat(tasks.getBackoffMax()).isEqualTo(tasks.getBackoffBase());
              assertThat(tasks.getClaimMargin()).isEqualTo(Duration.ofSeconds(15));
            });
  }

  @ParameterizedTest
  @MethodSource("invalidTaskProperties")
  void aTaskValueTasksCannotRunWithFailsStartupNamingItsProperty(
      String propertyValue, String expectedMessage) {
    contextRunner
        .withPropertyValues(propertyValue)
        .run(
            context -> {
              assertThat(context).hasFailed();
              assertThat(causeMessages(context.getStartupFailure())).contains(expectedMessage);
            });
  }

  private static Stream<Arguments> invalidTaskProperties() {
    return Stream.of(
        Arguments.of(
            "opencop.connect.tasks.sweep-interval=0s",
            "opencop.connect.tasks.sweep-interval must be positive: PT0S"),
        Arguments.of(
            "opencop.connect.tasks.time-limit=-1s",
            "opencop.connect.tasks.time-limit must be positive: PT-1S"),
        Arguments.of(
            "opencop.connect.tasks.backoff-base=0s",
            "opencop.connect.tasks.backoff-base must be positive: PT0S"),
        Arguments.of(
            "opencop.connect.tasks.backoff-max=-10m",
            "opencop.connect.tasks.backoff-max must be positive: PT-10M"),
        Arguments.of(
            "opencop.connect.tasks.claim-margin=-1m",
            "opencop.connect.tasks.claim-margin must be positive: PT-1M"),
        Arguments.of(
            "opencop.connect.tasks.claim-margin=0s",
            "opencop.connect.tasks.claim-margin must be positive: PT0S"),
        Arguments.of(
            "opencop.connect.tasks.claim-margin=14999ms",
            "opencop.connect.tasks.claim-margin must be at least PT15S, for a last attempt and its"
                + " give-up to stop past their time limits: PT14.999S"),
        Arguments.of(
            "opencop.connect.tasks.send-timeout=0s",
            "opencop.connect.tasks.send-timeout must be positive: PT0S"),
        Arguments.of(
            "opencop.connect.tasks.backoff-max=10s",
            "opencop.connect.tasks.backoff-max must not be less than backoff-base (PT30S): PT10S"),
        Arguments.of(
            "opencop.connect.tasks.max-attempts=0",
            "opencop.connect.tasks.max-attempts must be at least 1: 0"),
        Arguments.of(
            "opencop.connect.tasks.per-connection=0",
            "opencop.connect.tasks.per-connection must be at least 1: 0"),
        Arguments.of(
            "opencop.connect.tasks.per-instance=-1",
            "opencop.connect.tasks.per-instance must be at least 1: -1"));
  }

  private static String causeMessages(Throwable failure) {
    var messages = new StringBuilder();
    for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
      messages.append(cause.getMessage()).append('\n');
    }
    return messages.toString();
  }

  @TestConfiguration(proxyBeanMethods = false)
  @EnableConfigurationProperties(ConnectProperties.class)
  static class PropertiesTestConfig {}
}
