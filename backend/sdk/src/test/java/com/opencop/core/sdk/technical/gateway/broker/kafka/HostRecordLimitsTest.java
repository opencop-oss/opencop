// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.broker.kafka;

import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatNoException;

import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopMessageType;
import org.junit.jupiter.api.Test;

class HostRecordLimitsTest {

  private static final OpencopMessageType TYPE = OpencopMessageType.GROUP_CHANGES_REPORTED;

  @Test
  void aBodyAsLargeAsOneRecordCarriesIsCarried() {
    var body = new byte[HostRecordLimits.MAX_BODY_BYTES];

    assertThatNoException().isThrownBy(() -> HostRecordLimits.requireCarried(TYPE, body));
  }

  /** The refusal names the record's type, so its log says which record was too large. */
  @Test
  void aBodyOneByteLargerIsRefusedNamingItsType() {
    var body = new byte[HostRecordLimits.MAX_BODY_BYTES + 1];

    assertThatIllegalArgumentException()
        .isThrownBy(() -> HostRecordLimits.requireCarried(TYPE, body))
        .withMessageContaining(TYPE.value());
  }
}
