// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

class StableKeySyntaxTest {

  @ParameterizedTest
  @ValueSource(strings = {"data-sync", "data-packages", "a", "v2", "a-1-b"})
  void aLowercaseKebabCaseKeyIsValid(String key) {
    assertThat(StableKeySyntax.isValid(key)).isTrue();
  }

  @ParameterizedTest
  @NullAndEmptySource
  @ValueSource(strings = {"Data-Sync", "data_sync", "-data", "data-", "data--sync", "data sync"})
  void anythingElseIsNot(String key) {
    assertThat(StableKeySyntax.isValid(key)).isFalse();
  }

  @Test
  void aVeryLongKeyIsCheckedWithoutExhaustingTheStack() {
    var segments = "a-".repeat(200_000);

    assertThat(StableKeySyntax.isValid(segments + "a")).isTrue();
    assertThat(StableKeySyntax.isValid(segments)).isFalse();
  }

  @Test
  void requiringAValidKeyNamesWhatItIsWhenItIsNot() {
    assertThat(StableKeySyntax.requireValid("data-sync", "Extension id")).isEqualTo("data-sync");
    assertThatThrownBy(() -> StableKeySyntax.requireValid("Data", "Extension id"))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessage("Extension id must be lowercase kebab-case: Data");
  }
}
