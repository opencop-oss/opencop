// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.nudge;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class SocketReconciliationNudgeTest {

  private static final String EXTENSION_ID = "sync";

  private final ObjectMapper objectMapper = new ObjectMapper();

  @Test
  void aNudgeIsReadBackAsItWasSentOnTheReconciliationChannel() {
    var lifecycle = SocketReconciliationNudge.current();
    var records = SocketReconciliationNudge.recordsChanged(EXTENSION_ID);

    assertThat(roundTrip(lifecycle)).isEqualTo(lifecycle);
    assertThat(roundTrip(records)).isEqualTo(records);
    assertThat(lifecycle.extensionId()).isNull();
    assertThat(records.extensionId()).isEqualTo(EXTENSION_ID);
    assertThat(lifecycle.channel()).isEqualTo("opencop_connect_reconciliation_nudges");
  }

  private SocketReconciliationNudge roundTrip(SocketReconciliationNudge nudge) {
    return objectMapper.readValue(
        objectMapper.writeValueAsString(nudge), SocketReconciliationNudge.class);
  }
}
