// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection.extension;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import org.junit.jupiter.api.Test;

class ExtensionResponseTest {

  /** A success status no extension answer uses. */
  private static final int CREATED = 201;

  @Test
  void eachResponseAnswersWithItsStatus() {
    assertThat(ExtensionResponse.none().status()).isEqualTo(204);
    assertThat(ExtensionResponse.json(String.class).status()).isEqualTo(200);
    assertThat(ExtensionResponse.accepted(String.class).status()).isEqualTo(202);
    assertThat(ExtensionResponse.binary("application/zip").status()).isEqualTo(200);
  }

  /** The host checks the value against the type, and a boxed value is never a primitive. */
  @Test
  void aJsonResponseOfAPrimitiveAcceptsItsWrapper() {
    assertThat(ExtensionResponse.json(int.class).accepts(7)).isTrue();
    assertThat(ExtensionResponse.accepted(long.class).accepts(7L)).isTrue();
    assertThat(ExtensionResponse.json(String.class).accepts(7)).isFalse();
  }

  /** Work that finishes later is answered as a JSON body, with its own status. */
  @Test
  void anAcceptedResponseIsAJsonBodyAnsweredAsStartedWork() {
    assertThat(ExtensionResponse.accepted(String.class))
        .isEqualTo(new ExtensionResponse.Json<>(String.class, ExtensionResponse.Json.ACCEPTED));
    assertThat(ExtensionResponse.json(String.class))
        .isEqualTo(new ExtensionResponse.Json<>(String.class, ExtensionResponse.Json.OK));
  }

  @Test
  void aJsonBodyAnswersOnlyAResultOrStartedWork() {
    assertThatIllegalArgumentException()
        .isThrownBy(() -> new ExtensionResponse.Json<>(String.class, CREATED))
        .withMessageContaining(String.valueOf(CREATED));
  }
}
