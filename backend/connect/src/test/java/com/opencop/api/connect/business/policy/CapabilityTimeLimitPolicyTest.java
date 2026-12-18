// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.policy;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class CapabilityTimeLimitPolicyTest {

  private static final Duration STANDARD = Duration.ofSeconds(30);
  private static final Duration MAXIMUM = Duration.ofMinutes(5);

  @Test
  void aCapabilityThatDeclaresNoTimeLimitGetsTheStandardOne() {
    assertThat(CapabilityTimeLimitPolicy.timeLimit(Optional.empty(), STANDARD, MAXIMUM))
        .isEqualTo(STANDARD);
    assertThat(CapabilityTimeLimitPolicy.isCapped(Optional.empty(), MAXIMUM)).isFalse();
  }

  @Test
  void aDeclaredTimeLimitWithinTheMaximumIsKeptEvenBelowTheStandard() {
    var longer = Duration.ofMinutes(4);
    var shorter = Duration.ofSeconds(10);

    assertThat(CapabilityTimeLimitPolicy.timeLimit(Optional.of(longer), STANDARD, MAXIMUM))
        .isEqualTo(longer);
    assertThat(CapabilityTimeLimitPolicy.timeLimit(Optional.of(shorter), STANDARD, MAXIMUM))
        .isEqualTo(shorter);
    assertThat(CapabilityTimeLimitPolicy.isCapped(Optional.of(MAXIMUM), MAXIMUM)).isFalse();
  }

  @Test
  void aDeclaredTimeLimitAboveTheMaximumIsCutToIt() {
    var tooLong = Duration.ofHours(1);

    assertThat(CapabilityTimeLimitPolicy.timeLimit(Optional.of(tooLong), STANDARD, MAXIMUM))
        .isEqualTo(MAXIMUM);
    assertThat(CapabilityTimeLimitPolicy.isCapped(Optional.of(tooLong), MAXIMUM)).isTrue();
  }

  @Test
  void aTimeLimitThatIsNotPositiveFallsBackToTheStandard() {
    assertThat(CapabilityTimeLimitPolicy.timeLimit(Optional.of(Duration.ZERO), STANDARD, MAXIMUM))
        .isEqualTo(STANDARD);
    assertThat(
            CapabilityTimeLimitPolicy.timeLimit(
                Optional.of(Duration.ofSeconds(-1)), STANDARD, MAXIMUM))
        .isEqualTo(STANDARD);
  }

  /** A connection task's standard limit is the host's maximum: a handler may ask for less only. */
  @Test
  void aTaskHandlerMayAskForLessTimeButNeverMore() {
    var asked = Duration.ofMinutes(2);

    assertThat(CapabilityTimeLimitPolicy.timeLimit(Optional.empty(), MAXIMUM, MAXIMUM))
        .isEqualTo(MAXIMUM);
    assertThat(CapabilityTimeLimitPolicy.timeLimit(Optional.of(asked), MAXIMUM, MAXIMUM))
        .isEqualTo(asked);
    assertThat(
            CapabilityTimeLimitPolicy.timeLimit(Optional.of(Duration.ofHours(1)), MAXIMUM, MAXIMUM))
        .isEqualTo(MAXIMUM);
  }
}
