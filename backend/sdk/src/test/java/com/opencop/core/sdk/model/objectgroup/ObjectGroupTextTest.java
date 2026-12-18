// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

class ObjectGroupTextTest {

  @Test
  void aKeyOrNameUpToTheLimitIsStoredAsItIs() {
    assertThat(ObjectGroupText.keyViolation(ObjectGroupTextCases.LONGEST)).isEmpty();
    assertThat(ObjectGroupText.nameViolation(ObjectGroupTextCases.LONGEST)).isEmpty();
    assertThat(ObjectGroupText.keyViolation(ObjectGroupTextCases.UNTRIMMED_WITH_TAB)).isEmpty();
  }

  @ParameterizedTest
  @MethodSource("com.opencop.core.sdk.model.objectgroup.ObjectGroupTextCases#refusedKeys")
  void aMissingBlankTooLongOrNulTextIsNeitherAKeyNorAName(String text) {
    assertThat(ObjectGroupText.keyViolation(text)).isPresent();
    assertThat(ObjectGroupText.nameViolation(text)).isPresent();
  }

  @ParameterizedTest
  @MethodSource("com.opencop.core.sdk.model.objectgroup.ObjectGroupTextCases#controlCharacters")
  void aControlCharacterIsRefusedInANameButNotInAKey(String text) {
    assertThat(ObjectGroupText.keyViolation(text)).isEmpty();
    assertThat(ObjectGroupText.nameViolation(text)).contains("must not contain control characters");
  }
}
