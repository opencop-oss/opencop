// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class AbstractLeadershipCoordinatorTest {

  private final ScriptedLeadership leadership = new ScriptedLeadership("core");

  @AfterEach
  void tearDown() {
    leadership.destroy();
  }

  @Test
  void isLeading_isTrueOnlyForTheTermThatCurrentlyLeads() {
    leadership.start(); // grants nothing; makes the final stop() close the coordinator
    assertThat(leadership.isLeading(0)).as("before the first grant").isFalse();
    assertThat(leadership.isLeading(1)).as("before the first grant").isFalse();

    leadership.grantNextTerm();
    assertThat(leadership.isLeading(1)).isTrue();
    assertThat(leadership.isLeading(2)).isFalse();

    leadership.revokeCurrentTerm();
    assertThat(leadership.isLeading(1)).as("after term 1 was revoked").isFalse();

    leadership.grantNextTerm();
    assertThat(leadership.isLeading(1)).as("term 1 after a quick regrant").isFalse();
    assertThat(leadership.isLeading(2)).isTrue();

    leadership.stop(); // CLOSED; stop() does nothing to a coordinator that never started
    assertThat(leadership.isLeading(2)).as("after close").isFalse();
  }
}
