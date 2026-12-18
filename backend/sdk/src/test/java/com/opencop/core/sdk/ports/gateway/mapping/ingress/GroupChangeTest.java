// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.mapping.ingress;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.opencop.core.sdk.model.objectgroup.ObjectGroupTextCases;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

/** A mapper's Group Changes take group keys by the same rule as the host's Object Group port. */
class GroupChangeTest {

  private static final String OBJECT_ID = "OBJECT-1";
  private static final String GROUP_KEY = "alpha";

  @Test
  void aKeyUpToTheLimitIsTakenAsItIs() {
    assertThat(groupKeyOf(GroupChange.retire(ObjectGroupTextCases.LONGEST)))
        .isEqualTo(ObjectGroupTextCases.LONGEST);
    assertThat(groupKeyOf(GroupChange.retire(ObjectGroupTextCases.UNTRIMMED_WITH_TAB)))
        .isEqualTo(ObjectGroupTextCases.UNTRIMMED_WITH_TAB);
  }

  /** A missing key fails as a null argument; any other refused one as an illegal one. */
  @ParameterizedTest
  @MethodSource("com.opencop.core.sdk.model.objectgroup.ObjectGroupTextCases#refusedKeys")
  void aKeyOrObjectIdTheHostsPortRefusesIsRefusedHereToo(String text) {
    var refusal = text == null ? NullPointerException.class : IllegalArgumentException.class;

    assertThatThrownBy(() -> GroupChange.retire(text)).isInstanceOf(refusal);
    assertThatThrownBy(() -> GroupChange.join(OBJECT_ID, text)).isInstanceOf(refusal);
    assertThatThrownBy(() -> GroupChange.join(text, GROUP_KEY)).isInstanceOf(refusal);
    assertThatThrownBy(() -> GroupChange.leave(OBJECT_ID, text)).isInstanceOf(refusal);
    assertThatThrownBy(() -> GroupChange.leave(text, GROUP_KEY)).isInstanceOf(refusal);
    assertThatThrownBy(() -> GroupChange.members(text, Set.of(OBJECT_ID))).isInstanceOf(refusal);
    assertThatThrownBy(() -> GroupChange.members(GROUP_KEY, Collections.singleton(text)))
        .isInstanceOf(refusal);
  }

  @Test
  void aMemberListKeepsItsOwnCopy() {
    var objectIds = new LinkedHashSet<>(List.of(OBJECT_ID, "beta"));
    var members = (GroupChange.Members) GroupChange.members(GROUP_KEY, objectIds);
    objectIds.clear();

    assertThat(members.objectIds()).containsExactly(OBJECT_ID, "beta");
    assertThatThrownBy(() -> members.objectIds().add("gamma"))
        .isInstanceOf(UnsupportedOperationException.class);
    assertThat(((GroupChange.Members) GroupChange.members(GROUP_KEY, Set.of())).objectIds())
        .isEmpty();
  }

  /**
   * A member list leaves the objects it makes leave on the map, as every Group Change does, unless
   * it asks to hide those it leaves orphaned.
   */
  @Test
  void aMemberListKeepsTheObjectsItLeavesOutUnlessItAsksToHideThem() {
    var objectIds = Set.of(OBJECT_ID);

    assertThat(((GroupChange.Members) GroupChange.members(GROUP_KEY, objectIds)).orphans())
        .isEqualTo(GroupChange.Orphans.KEEP);
    assertThat(
            ((GroupChange.Members)
                    GroupChange.members(GROUP_KEY, objectIds, GroupChange.Orphans.HIDE))
                .orphans())
        .isEqualTo(GroupChange.Orphans.HIDE);
    assertThatThrownBy(() -> GroupChange.members(GROUP_KEY, objectIds, null))
        .isInstanceOf(NullPointerException.class);
  }

  /** Control characters are refused only in names, which Group Changes do not carry. */
  @ParameterizedTest
  @MethodSource("com.opencop.core.sdk.model.objectgroup.ObjectGroupTextCases#controlCharacters")
  void aKeyWithAControlCharacterIsTaken(String key) {
    assertThat(groupKeyOf(GroupChange.retire(key))).isEqualTo(key);
  }

  private static String groupKeyOf(GroupChange change) {
    return ((GroupChange.Retire) change).groupKey();
  }
}
