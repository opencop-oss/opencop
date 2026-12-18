// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.policy.event;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.Optional;
import org.junit.jupiter.api.Test;

class StorableObjectIdPolicyTest {

  @Test
  void anObjectIdOfAtMostTheMostCharactersStoredCanBeStored() {
    assertEquals(
        Optional.empty(),
        StorableObjectIdPolicy.violation("x".repeat(StorableObjectIdPolicy.MAX_LENGTH)));
  }

  @Test
  void aLongerObjectIdCannot() {
    assertEquals(
        Optional.of("is longer than 255 characters"),
        StorableObjectIdPolicy.violation("x".repeat(StorableObjectIdPolicy.MAX_LENGTH + 1)));
  }

  @Test
  void charactersOutsideTheBasicMultilingualPlaneCountOnceEach() {
    var emoji = "😀";

    assertEquals(
        Optional.empty(),
        StorableObjectIdPolicy.violation(emoji.repeat(StorableObjectIdPolicy.MAX_LENGTH)));
    assertEquals(
        Optional.of("is longer than 255 characters"),
        StorableObjectIdPolicy.violation(emoji.repeat(StorableObjectIdPolicy.MAX_LENGTH + 1)));
  }

  @Test
  void anObjectIdHoldingANulCharacterCannot() {
    assertEquals(
        Optional.of("holds a NUL character"), StorableObjectIdPolicy.violation("event\u00001"));
  }

  @Test
  void noObjectIdOrABlankOneIsLeftToTheSave() {
    assertEquals(Optional.empty(), StorableObjectIdPolicy.violation(null));
    assertEquals(Optional.empty(), StorableObjectIdPolicy.violation(""));
    assertEquals(Optional.empty(), StorableObjectIdPolicy.violation("  "));
  }
}
