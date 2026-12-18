// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.policy;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.OptionalInt;
import org.junit.jupiter.api.Test;

class ConnectionTaskAttemptPolicyTest {

  private static final Duration BASE = Duration.ofSeconds(30);
  private static final Duration MAXIMUM = Duration.ofMinutes(10);

  @Test
  void doublesTheDelayAfterEachFailedAttemptUpToTheMaximum() {
    assertThat(ConnectionTaskAttemptPolicy.backoff(1, BASE, MAXIMUM)).isEqualTo(BASE);
    assertThat(ConnectionTaskAttemptPolicy.backoff(2, BASE, MAXIMUM)).hasSeconds(60);
    assertThat(ConnectionTaskAttemptPolicy.backoff(4, BASE, MAXIMUM)).hasSeconds(240);
    assertThat(ConnectionTaskAttemptPolicy.backoff(6, BASE, MAXIMUM)).isEqualTo(MAXIMUM);
    assertThat(ConnectionTaskAttemptPolicy.backoff(Integer.MAX_VALUE, BASE, MAXIMUM))
        .isEqualTo(MAXIMUM);
  }

  @Test
  void aHandlerMayAskForFewerAttemptsButNeverMore() {
    assertThat(ConnectionTaskAttemptPolicy.maxAttempts(OptionalInt.empty(), 5)).isEqualTo(5);
    assertThat(ConnectionTaskAttemptPolicy.maxAttempts(OptionalInt.of(2), 5)).isEqualTo(2);
    assertThat(ConnectionTaskAttemptPolicy.maxAttempts(OptionalInt.of(9), 5)).isEqualTo(5);
    assertThat(ConnectionTaskAttemptPolicy.maxAttempts(OptionalInt.of(0), 5)).isEqualTo(5);
  }
}
