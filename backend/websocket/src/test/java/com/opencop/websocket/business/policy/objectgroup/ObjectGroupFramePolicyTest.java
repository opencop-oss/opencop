// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.business.policy.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ObjectGroupFramePolicyTest {

  private static final int THRESHOLD_BYTES = 64 * 1024;

  @Test
  void aFrameUpToTheThresholdIsSentAsIs() {
    assertThat(ObjectGroupFramePolicy.compressed(new byte[THRESHOLD_BYTES])).isFalse();
  }

  @Test
  void aFrameOverTheThresholdIsCompressed() {
    assertThat(ObjectGroupFramePolicy.compressed(new byte[THRESHOLD_BYTES + 1])).isTrue();
  }
}
