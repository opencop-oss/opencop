// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.secrets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import java.util.UUID;
import org.junit.jupiter.api.Test;

class ExtensionSecretEntryPathTest {

  private static final UUID SOURCE_ID = UUID.fromString("0d1e2f30-4152-4637-8899-aabbccddeeff");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("9a8b7c6d-5e4f-4a3b-9c2d-1e0f2a3b4c5d");

  @Test
  void placesTheEntryUnderTheConnectionTheIntegrationAndTheExtension() {
    assertThat(ExtensionSecretEntryPath.of(SOURCE_ID, INTEGRATION_ID, "sample-extension"))
        .isEqualTo(
            "opencop/shared/connect/"
                + SOURCE_ID
                + "/extensions/"
                + INTEGRATION_ID
                + "/sample-extension");
  }

  @Test
  void refusesAnExtensionIdThatCouldNameAnotherPath() {
    assertThatIllegalArgumentException()
        .isThrownBy(() -> ExtensionSecretEntryPath.of(SOURCE_ID, INTEGRATION_ID, "../client"));
  }
}
