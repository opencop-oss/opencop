// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.policy.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange.Orphans;
import com.opencop.processor.business.model.objectgroup.GroupRowChanges;
import com.opencop.processor.business.model.objectgroup.GroupWideChange;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ObjectGroupMembershipPolicyTest {

  private static final UUID SOURCE = UUID.fromString("7a1c6f0e-3b2d-4c5e-8f9a-0b1c2d3e4f5a");
  private static final String ALPHA = "group-alpha";
  private static final String OBJECT_ID = "OBJECT-1";
  private static final String OTHER_OBJECT_ID = "OBJECT-2";
  private static final GroupWideChange UNTOUCHED = GroupWideChange.none(SOURCE, ALPHA);

  @Test
  void aRetiredGroupLosesItsMembersAndIsRecordedGone() {
    assertThat(ObjectGroupMembershipPolicy.retired(UNTOUCHED))
        .isEqualTo(new GroupWideChange(SOURCE, ALPHA, true, false, true));
  }

  @Test
  void aReactivatedGroupKeepsItsMembersAndIsNoLongerRecordedGone() {
    assertThat(ObjectGroupMembershipPolicy.reactivated(UNTOUCHED))
        .isEqualTo(new GroupWideChange(SOURCE, ALPHA, false, true, false));
  }

  /** A group retired again after the batch forgot it was gone is recorded gone anew. */
  @Test
  void aRetirementAfterAGroupWasForgottenRecordsItGoneAnew() {
    var forgotten = ObjectGroupMembershipPolicy.reactivated(UNTOUCHED);

    assertThat(ObjectGroupMembershipPolicy.retired(forgotten))
        .isEqualTo(new GroupWideChange(SOURCE, ALPHA, true, true, true));
  }

  /** Memberships a retirement ended stay ended when the group is reactivated after it. */
  @Test
  void aReactivationAfterARetirementKeepsItsMembershipsEnded() {
    var retired = ObjectGroupMembershipPolicy.retired(UNTOUCHED);

    assertThat(ObjectGroupMembershipPolicy.reactivated(retired))
        .isEqualTo(new GroupWideChange(SOURCE, ALPHA, true, true, false));
  }

  @Test
  void aMemberListEndsTheMembershipsOfTheObjectsItLeavesOut() {
    assertThat(ObjectGroupMembershipPolicy.listed(UNTOUCHED, Set.of(OBJECT_ID), Orphans.KEEP))
        .isEqualTo(
            new GroupWideChange(
                SOURCE, ALPHA, true, Set.of(OBJECT_ID), false, false, GroupRowChanges.NONE, false));
  }

  /** Of two member lists, only an object both list keeps its membership from before the batch. */
  @Test
  void aSecondMemberListKeepsOnlyWhatBothList() {
    var first =
        ObjectGroupMembershipPolicy.listed(
            UNTOUCHED, Set.of(OBJECT_ID, OTHER_OBJECT_ID), Orphans.KEEP);

    assertThat(ObjectGroupMembershipPolicy.listed(first, Set.of(OBJECT_ID), Orphans.KEEP))
        .isEqualTo(
            new GroupWideChange(
                SOURCE, ALPHA, true, Set.of(OBJECT_ID), false, false, GroupRowChanges.NONE, false));
  }

  /** A member list after a retirement keeps nothing from before it, and the group stays gone. */
  @Test
  void aMemberListAfterARetirementKeepsItsMembershipsEnded() {
    var retired = ObjectGroupMembershipPolicy.retired(UNTOUCHED);

    assertThat(ObjectGroupMembershipPolicy.listed(retired, Set.of(OBJECT_ID), Orphans.KEEP))
        .isEqualTo(new GroupWideChange(SOURCE, ALPHA, true, false, true));
  }

  @Test
  void aRetirementAfterAMemberListEndsEveryMembership() {
    var listed = ObjectGroupMembershipPolicy.listed(UNTOUCHED, Set.of(OBJECT_ID), Orphans.KEEP);

    assertThat(ObjectGroupMembershipPolicy.retired(listed))
        .isEqualTo(new GroupWideChange(SOURCE, ALPHA, true, false, true));
  }

  @Test
  void aReactivationAfterAMemberListKeepsWhatTheListKept() {
    var listed = ObjectGroupMembershipPolicy.listed(UNTOUCHED, Set.of(OBJECT_ID), Orphans.KEEP);

    assertThat(ObjectGroupMembershipPolicy.reactivated(listed))
        .isEqualTo(
            new GroupWideChange(
                SOURCE, ALPHA, true, Set.of(OBJECT_ID), true, false, GroupRowChanges.NONE, false));
  }

  @Test
  void theHostCreatingANewGroupForgetsItWasGoneAndKeepsThatTheHostCreatedIt() {
    assertThat(ObjectGroupMembershipPolicy.created(UNTOUCHED))
        .isEqualTo(
            new GroupWideChange(
                SOURCE,
                ALPHA,
                false,
                Set.of(),
                true,
                false,
                GroupRowChanges.NONE.withCreated(),
                false));
  }

  /** Whether the host found a group to delete, what was recorded under the key ends alike. */
  @Test
  void theHostDeletingAGroupEndsItsMembershipsAndKeepsThatTheHostDeletedIt() {
    assertThat(ObjectGroupMembershipPolicy.deleted(UNTOUCHED))
        .isEqualTo(
            new GroupWideChange(
                SOURCE,
                ALPHA,
                true,
                Set.of(),
                true,
                false,
                GroupRowChanges.NONE.withDeleted(),
                false));
    assertThat(ObjectGroupMembershipPolicy.alreadyDeleted(UNTOUCHED))
        .isEqualTo(new GroupWideChange(SOURCE, ALPHA, true, true, false));
  }

  /** What the host did to the group is kept through whatever follows it in the batch. */
  @Test
  void coresCreatesAndDeletesAreKeptThroughLaterChanges() {
    var created = ObjectGroupMembershipPolicy.created(UNTOUCHED);
    var createdThenDeleted = ObjectGroupMembershipPolicy.deleted(created);

    assertThat(ObjectGroupMembershipPolicy.retired(created).row().created()).isTrue();
    assertThat(createdThenDeleted)
        .isEqualTo(
            new GroupWideChange(
                SOURCE,
                ALPHA,
                true,
                Set.of(),
                true,
                false,
                GroupRowChanges.NONE.withCreated().withDeleted(),
                false));
    assertThat(
            ObjectGroupMembershipPolicy.listed(createdThenDeleted, Set.of(OBJECT_ID), Orphans.KEEP)
                .row()
                .deleted())
        .isTrue();
    assertThat(ObjectGroupMembershipPolicy.alreadyDeleted(created).row().created()).isTrue();
  }

  /**
   * A member list asking to hide what it leaves orphaned says so of the memberships it ends, which
   * the host's records of the group that end none keep.
   */
  @Test
  void aMemberListHidingWhatItLeavesOutKeepsSayingSoThroughRecordsEndingNoMembership() {
    var listed = ObjectGroupMembershipPolicy.listed(UNTOUCHED, Set.of(OBJECT_ID), Orphans.HIDE);

    assertThat(listed)
        .isEqualTo(
            new GroupWideChange(
                SOURCE, ALPHA, true, Set.of(OBJECT_ID), false, false, GroupRowChanges.NONE, true));
    assertThat(ObjectGroupMembershipPolicy.reactivated(listed).hidesLeftOut()).isTrue();
    assertThat(ObjectGroupMembershipPolicy.created(listed).hidesLeftOut()).isTrue();
    assertThat(ObjectGroupMembershipPolicy.renamed(listed).hidesLeftOut()).isTrue();
    assertThat(
            ObjectGroupMembershipPolicy.listed(listed, Set.of(OBJECT_ID), Orphans.HIDE)
                .hidesLeftOut())
        .isTrue();
  }

  /**
   * Once a member list hiding what it leaves orphaned ended the group's memberships first, what the
   * step ends after it, by a retirement, a deletion or a list keeping its orphans, is reported too,
   * for the batch to tell those the first list ended.
   */
  @Test
  void whatEndsAfterAHidingMemberListIsReportedToTell() {
    var listed = ObjectGroupMembershipPolicy.listed(UNTOUCHED, Set.of(OBJECT_ID), Orphans.HIDE);

    assertThat(ObjectGroupMembershipPolicy.retired(listed).hidesLeftOut()).isTrue();
    assertThat(ObjectGroupMembershipPolicy.deleted(listed).hidesLeftOut()).isTrue();
    assertThat(ObjectGroupMembershipPolicy.alreadyDeleted(listed).hidesLeftOut()).isTrue();
    assertThat(
            ObjectGroupMembershipPolicy.listed(listed, Set.of(OBJECT_ID), Orphans.KEEP)
                .hidesLeftOut())
        .isTrue();
  }

  /**
   * Once a group's memberships first ended in another way, by a retirement, a deletion or a list
   * keeping its orphans, a member list hiding what it leaves orphaned after it has none of them
   * reported: the batch tells what that list ends of the objects it named itself.
   */
  @Test
  void aHidingMemberListAfterAnotherEndingHasNothingReported() {
    var retired = ObjectGroupMembershipPolicy.retired(UNTOUCHED);
    var deleted = ObjectGroupMembershipPolicy.deleted(UNTOUCHED);
    var keeping = ObjectGroupMembershipPolicy.listed(UNTOUCHED, Set.of(OBJECT_ID), Orphans.KEEP);

    assertThat(retired.hidesLeftOut()).isFalse();
    assertThat(keeping.hidesLeftOut()).isFalse();
    for (var before : List.of(retired, deleted, keeping)) {
      assertThat(
              ObjectGroupMembershipPolicy.listed(before, Set.of(OBJECT_ID), Orphans.HIDE)
                  .hidesLeftOut())
          .isFalse();
    }
  }

  /** A rename changes no membership, and is kept through whatever follows it in the batch. */
  @Test
  void theHostRenamingAGroupChangesOnlyThatTheHostRenamedIt() {
    var renamed = ObjectGroupMembershipPolicy.renamed(UNTOUCHED);

    assertThat(renamed)
        .isEqualTo(
            new GroupWideChange(
                SOURCE,
                ALPHA,
                false,
                Set.of(),
                false,
                false,
                GroupRowChanges.NONE.withRenamed(),
                false));
    assertThat(ObjectGroupMembershipPolicy.retired(renamed).row().renamed()).isTrue();
    assertThat(ObjectGroupMembershipPolicy.deleted(renamed).row().renamed()).isTrue();
    assertThat(ObjectGroupMembershipPolicy.created(renamed).row().renamed()).isTrue();
    assertThat(ObjectGroupMembershipPolicy.renamed(ObjectGroupMembershipPolicy.retired(UNTOUCHED)))
        .isEqualTo(
            new GroupWideChange(
                SOURCE,
                ALPHA,
                true,
                Set.of(),
                false,
                true,
                GroupRowChanges.NONE.withRenamed(),
                false));
  }
}
