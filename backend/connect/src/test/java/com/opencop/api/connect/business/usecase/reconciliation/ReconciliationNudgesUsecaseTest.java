// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.usecase.reconciliation;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.model.nudge.SocketReconciliationNudge;
import java.util.Set;
import org.junit.jupiter.api.Test;

class ReconciliationNudgesUsecaseTest {

  private static final String READ_EXTENSION = "sync";
  private static final String UNREAD_EXTENSION = "audit";

  private final ReconciliationNudgesUsecase nudges =
      new ReconciliationNudgesUsecase(Set.of(READ_EXTENSION));

  @Test
  void aChangeToAConnectionItselfWarrantsAReconcile() {
    assertThat(nudges.warrantsReconciliation(SocketReconciliationNudge.current())).isTrue();
  }

  @Test
  void aRecordsChangeAnOnConnectActionReadsWarrantsAReconcile() {
    assertThat(
            nudges.warrantsReconciliation(SocketReconciliationNudge.recordsChanged(READ_EXTENSION)))
        .isTrue();
  }

  @Test
  void aRecordsChangeNoOnConnectActionReadsWarrantsNone() {
    assertThat(
            nudges.warrantsReconciliation(
                SocketReconciliationNudge.recordsChanged(UNREAD_EXTENSION)))
        .isFalse();
  }
}
