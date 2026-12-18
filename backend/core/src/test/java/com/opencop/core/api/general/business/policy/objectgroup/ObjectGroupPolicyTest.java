// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.policy.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.opencop.core.api.general.business.model.objectgroup.ObjectGroupCreation;
import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupTextCases;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionException;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionObjectGroups;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

class ObjectGroupPolicyTest {

  private static final UUID GROUP_ID = UUID.fromString("3f6b2a1c-8d4e-4f5a-9b6c-7d8e9f0a1b2c");
  private static final ObjectGroup LOCKED =
      new ObjectGroup(GROUP_ID, "alpha", "Alpha", ObjectGroupState.ACTIVE, true);
  private static final ObjectGroup RETIRED =
      new ObjectGroup(GROUP_ID, "alpha", "Alpha", ObjectGroupState.RETIRED, true);

  @Test
  void aKeyOrNameUpToTheLimitIsTakenAsItIs() throws Exception {
    assertThat(ObjectGroupPolicy.requireKey(ObjectGroupTextCases.LONGEST))
        .isEqualTo(ObjectGroupTextCases.LONGEST);
    assertThat(ObjectGroupPolicy.requireName(ObjectGroupTextCases.LONGEST))
        .isEqualTo(ObjectGroupTextCases.LONGEST);
    assertThat(ObjectGroupPolicy.requireKey(ObjectGroupTextCases.UNTRIMMED_WITH_TAB))
        .isEqualTo(ObjectGroupTextCases.UNTRIMMED_WITH_TAB);
  }

  /** The same texts a mapper's Group Changes refuse. */
  @ParameterizedTest
  @MethodSource("com.opencop.core.sdk.model.objectgroup.ObjectGroupTextCases#refusedKeys")
  void aMissingBlankTooLongOrNulKeyOrNameIsInvalid(String text) {
    assertRefusedWith(() -> ObjectGroupPolicy.requireKey(text), ConnectionObjectGroups.INVALID);
    assertRefusedWith(() -> ObjectGroupPolicy.requireName(text), ConnectionObjectGroups.INVALID);
  }

  @ParameterizedTest
  @MethodSource("com.opencop.core.sdk.model.objectgroup.ObjectGroupTextCases#controlCharacters")
  void aControlCharacterIsInvalidInANameButNotInAKey(String text) throws Exception {
    assertThat(ObjectGroupPolicy.requireKey(text)).isEqualTo(text);
    assertRefusedWith(() -> ObjectGroupPolicy.requireName(text), ConnectionObjectGroups.INVALID);
  }

  @Test
  void aCreateOfAMissingGroupMakesANewOne() throws Exception {
    assertThat(ObjectGroupPolicy.creation(Optional.empty(), true))
        .isEqualTo(ObjectGroupCreation.CREATE);
  }

  @Test
  void aCreateFindingTheSameGroupIsASafeRepeat() throws Exception {
    assertThat(ObjectGroupPolicy.creation(Optional.of(LOCKED), true))
        .isEqualTo(ObjectGroupCreation.REPEAT);
  }

  @Test
  void aCreateFindingTheSameGroupRetiredReactivatesIt() throws Exception {
    assertThat(ObjectGroupPolicy.creation(Optional.of(RETIRED), true))
        .isEqualTo(ObjectGroupCreation.REACTIVATE);
  }

  @Test
  void aCreateFindingTheOtherLockIsRefusedRetiredOrNot() {
    assertRefusedWith(
        () -> ObjectGroupPolicy.creation(Optional.of(LOCKED), false),
        ConnectionObjectGroups.EXISTS);
    assertRefusedWith(
        () -> ObjectGroupPolicy.creation(Optional.of(RETIRED), false),
        ConnectionObjectGroups.EXISTS);
  }

  @Test
  void aConnectionAtItsLimitHasNoRoomForAnother() throws Exception {
    ObjectGroupPolicy.assertRoomForAnother(1, 2);

    assertRefusedWith(
        () -> ObjectGroupPolicy.assertRoomForAnother(2, 2), ConnectionObjectGroups.LIMIT_EXCEEDED);
  }

  private static void assertRefusedWith(ThrowingCall call, String code) {
    assertThatThrownBy(call::run)
        .isInstanceOfSatisfying(
            ConnectionExtensionException.class,
            refused -> assertThat(refused.code()).contains(code));
  }

  @FunctionalInterface
  private interface ThrowingCall {
    void run() throws Exception;
  }
}
