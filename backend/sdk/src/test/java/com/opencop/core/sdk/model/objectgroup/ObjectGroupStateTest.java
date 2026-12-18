// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ObjectGroupStateTest {

  @Test
  void aGroupTheDataPlaneRecordedGoneUpstreamIsRetired() {
    assertThat(ObjectGroupState.of(true)).isEqualTo(ObjectGroupState.RETIRED);
  }

  @Test
  void aGroupNotRecordedGoneUpstreamIsActive() {
    assertThat(ObjectGroupState.of(false)).isEqualTo(ObjectGroupState.ACTIVE);
  }
}
