// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.policy.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ContentMediaIdPolicyTest {

  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
  private static final UUID OTHER_SOURCE = UUID.fromString("00000000-0000-4000-8000-0000000000a2");
  private static final String SHA256 = "a".repeat(64);

  @Test
  void theSameFileOfTheSameSourceIsAlwaysTheSameMedia() {
    assertThat(ContentMediaIdPolicy.sourceFileId(SOURCE, SHA256))
        .isEqualTo(ContentMediaIdPolicy.sourceFileId(SOURCE, SHA256));
  }

  @Test
  void eachSourceKeepsItsOwnCopy() {
    assertThat(ContentMediaIdPolicy.sourceFileId(SOURCE, SHA256))
        .isNotEqualTo(ContentMediaIdPolicy.sourceFileId(OTHER_SOURCE, SHA256));
  }

  @Test
  void itsIdIsPersistedSoItNeverChanges() {
    assertThat(ContentMediaIdPolicy.sourceFileId(SOURCE, SHA256))
        .isEqualTo(
            UUID.nameUUIDFromBytes(
                ("attachment:" + SOURCE + ":" + SHA256).getBytes(StandardCharsets.UTF_8)));
  }

  /** Stored icon URLs name it, so it never changes either. */
  @Test
  void anIconsIdIsPersistedSoItNeverChanges() {
    assertThat(ContentMediaIdPolicy.iconId(SHA256))
        .isEqualTo(UUID.nameUUIDFromBytes(("icon:" + SHA256).getBytes(StandardCharsets.UTF_8)));
  }

  /** The same bytes kept as a source's file and as an icon are two media. */
  @Test
  void aSourcesFileAndAnIconOfTheSameBytesAreTwoMedia() {
    assertThat(ContentMediaIdPolicy.iconId(SHA256))
        .isNotEqualTo(ContentMediaIdPolicy.sourceFileId(SOURCE, SHA256));
  }
}
