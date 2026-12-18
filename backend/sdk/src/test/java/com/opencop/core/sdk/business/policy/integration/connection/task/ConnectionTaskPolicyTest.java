// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.policy.integration.connection.task;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ConnectionTaskPolicyTest {

  private static final UUID INTEGRATION_ID =
      UUID.fromString("4de74721-1dcc-4ce4-8124-c82a284f3a62");

  @Test
  void aPayloadWithinTheCapIsStorable() {
    assertThatCode(
            () ->
                ConnectionTaskPolicy.requireStorable("x".repeat(ConnectionTasks.MAX_PAYLOAD_BYTES)))
        .doesNotThrowAnyException();
  }

  @Test
  void aPayloadOverTheCapIsRefused() {
    assertThatIllegalArgumentException()
        .isThrownBy(
            () ->
                ConnectionTaskPolicy.requireStorable(
                    "x".repeat(ConnectionTasks.MAX_PAYLOAD_BYTES + 1)))
        .withMessageContaining("payload");
  }

  @Test
  void onlyAnIntegrationsMapperRunsTasks() {
    assertThat(ConnectionTaskPolicy.requireRunner(INTEGRATION_ID)).isEqualTo(INTEGRATION_ID);
    assertThatIllegalArgumentException()
        .isThrownBy(() -> ConnectionTaskPolicy.requireRunner(null))
        .withMessageContaining("no integration");
  }
}
