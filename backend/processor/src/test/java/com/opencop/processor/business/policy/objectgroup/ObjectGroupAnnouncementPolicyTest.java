// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.policy.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupOperation;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.processor.business.model.objectgroup.GroupRowChanges;
import com.opencop.processor.business.model.objectgroup.GroupWideChange;
import com.opencop.processor.business.model.objectgroup.HeldObjectGroup;
import com.opencop.processor.business.model.objectgroup.MembershipChange;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ObjectGroupAnnouncementPolicyTest {

  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000c01");
  private static final UUID ALPHA_ID = UUID.fromString("00000000-0000-4000-8000-000000000c11");
  private static final String ALPHA = "group-alpha";
  private static final HeldObjectGroup HELD_ALPHA =
      new HeldObjectGroup(SOURCE, ALPHA_ID, ALPHA, "Alpha", true, ObjectGroupState.ACTIVE);
  private static final HeldObjectGroup NOT_HELD = null;
  private static final List<String> NO_MEMBERS = List.of();

  @Test
  void joinsAndLeavesOfAHeldGroupAreAnnouncedAsTheyTookEffect() {
    assertThat(ObjectGroupAnnouncementPolicy.operations(joined("object-1"), HELD_ALPHA))
        .containsExactly(new ObjectGroupOperation.Joined("object-1", ALPHA));
    assertThat(ObjectGroupAnnouncementPolicy.operations(left("object-2"), HELD_ALPHA))
        .containsExactly(new ObjectGroupOperation.Left("object-2", ALPHA));
  }

  /**
   * A Membership of a key the host does not hold is recorded, and waits for its group unannounced.
   */
  @Test
  void membershipsOfAKeyTheHostDoesNotHoldAreNotAnnounced() {
    assertThat(ObjectGroupAnnouncementPolicy.operations(joined("object-1"), NOT_HELD)).isEmpty();
  }

  @Test
  void aRetirementThatEndedMembershipsEmptiesTheGroupThenRetiresIt() {
    assertThat(announced(groupWide(true, false, true), HELD_ALPHA))
        .containsExactly(
            new ObjectGroupOperation.Emptied(ALPHA),
            new ObjectGroupOperation.Group(alpha(ObjectGroupState.RETIRED)));
  }

  @Test
  void aRetirementOfAGroupWithoutMembersOnlyRetiresIt() {
    assertThat(announced(groupWide(false, false, true), HELD_ALPHA))
        .containsExactly(new ObjectGroupOperation.Group(alpha(ObjectGroupState.RETIRED)));
  }

  @Test
  void forgettingAGroupWasGoneMakesItActiveAgain() {
    assertThat(announced(groupWide(false, true, false), HELD_ALPHA))
        .containsExactly(new ObjectGroupOperation.Group(alpha(ObjectGroupState.ACTIVE)));
  }

  /** Forgotten then recorded gone again in one step: the group is as retired as it was. */
  @Test
  void aGroupStillGoneAfterItsStepIsNotAnnounced() {
    assertThat(announced(groupWide(false, true, true), HELD_ALPHA)).isEmpty();
  }

  /** A member list ends only what it leaves out, one Membership at a time, not the whole group. */
  @Test
  void aMemberListAnnouncesNothingOfItsOwn() {
    var listed =
        new GroupWideChange(
            SOURCE, ALPHA, true, Set.of("object-1"), false, false, GroupRowChanges.NONE, false);

    assertThat(announced(listed, HELD_ALPHA)).isEmpty();
  }

  @Test
  void aGroupWideChangeOfAKeyTheHostDoesNotHoldIsNotAnnounced() {
    assertThat(announced(groupWide(true, false, false), NOT_HELD)).isEmpty();
  }

  @Test
  void aGroupTheHostCreatedIsAnnouncedWithTheMembershipsRecordedForIt() {
    var created = withRowChanges(false, false, false, true, false, false);

    assertThat(
            ObjectGroupAnnouncementPolicy.operations(
                created, HELD_ALPHA, List.of("object-1", "object-2")))
        .containsExactly(
            new ObjectGroupOperation.Group(alpha(ObjectGroupState.ACTIVE)),
            new ObjectGroupOperation.Members(ALPHA, List.of("object-1", "object-2")));
  }

  /**
   * The group and its members replace whatever the client held under the key, so what else the step
   * did to the group as a whole, such as a deletion before the create, is not announced.
   */
  @Test
  void aCreatedGroupReplacesTheStepsOtherChangesToTheWholeGroup() {
    assertThat(announced(withRowChanges(true, true, false, true, true, false), HELD_ALPHA))
        .containsExactly(
            new ObjectGroupOperation.Group(alpha(ObjectGroupState.ACTIVE)),
            new ObjectGroupOperation.Members(ALPHA, NO_MEMBERS));
  }

  @Test
  void aGroupCreatedThenReportedGoneInOneStepIsAnnouncedRetired() {
    assertThat(announced(withRowChanges(false, true, true, true, false, false), HELD_ALPHA))
        .containsExactly(
            new ObjectGroupOperation.Group(alpha(ObjectGroupState.RETIRED)),
            new ObjectGroupOperation.Members(ALPHA, NO_MEMBERS));
  }

  /** The host said it created the group, but its commit did not hold: the row decides. */
  @Test
  void aCreateWithoutALiveGroupIsNotAnnounced() {
    assertThat(announced(withRowChanges(false, false, false, true, false, false), NOT_HELD))
        .isEmpty();
  }

  /**
   * A step in which the host both deleted and created a group under one key is announced by the row
   * that stands, whichever of the two commits held.
   */
  @Test
  void aStepThatDeletedAndCreatedAGroupIsAnnouncedByTheRowThatStands() {
    var deletedAndCreated = withRowChanges(true, true, false, true, true, false);

    assertThat(announced(deletedAndCreated, NOT_HELD))
        .containsExactly(new ObjectGroupOperation.GroupRemoved(ALPHA));
    assertThat(announced(deletedAndCreated, HELD_ALPHA))
        .containsExactly(
            new ObjectGroupOperation.Group(alpha(ObjectGroupState.ACTIVE)),
            new ObjectGroupOperation.Members(ALPHA, NO_MEMBERS));
  }

  /** Removing the group removes its Memberships with it, so no {@code emptied} precedes it. */
  @Test
  void aGroupTheHostDeletedIsRemoved() {
    assertThat(announced(withRowChanges(true, true, false, false, true, false), NOT_HELD))
        .containsExactly(new ObjectGroupOperation.GroupRemoved(ALPHA));
  }

  /**
   * The host said it deleted the group, but the group is still there, as when its commit did not
   * hold: only what the processor changed is announced.
   */
  @Test
  void aDeleteOfAGroupStillLiveIsAnnouncedByTheMembershipsItEnded() {
    assertThat(announced(withRowChanges(true, false, false, false, true, false), HELD_ALPHA))
        .containsExactly(new ObjectGroupOperation.Emptied(ALPHA));
  }

  /**
   * The group is announced as the host holds it once the batch committed: its new name and state.
   */
  @Test
  void aRenamedGroupIsAnnouncedAsItStands() {
    var renamedRetired =
        new HeldObjectGroup(SOURCE, ALPHA_ID, ALPHA, "Alpha team", true, ObjectGroupState.RETIRED);

    assertThat(announced(withRowChanges(false, false, false, false, false, true), renamedRetired))
        .containsExactly(
            new ObjectGroupOperation.Group(
                new ObjectGroup(ALPHA_ID, ALPHA, "Alpha team", ObjectGroupState.RETIRED, true)));
  }

  /** A step that renamed the group and changed its state tells of the group once. */
  @Test
  void aRenameInAStepThatRetiredTheGroupIsAnnouncedWithTheRetirement() {
    assertThat(announced(withRowChanges(true, false, true, false, false, true), HELD_ALPHA))
        .containsExactly(
            new ObjectGroupOperation.Emptied(ALPHA),
            new ObjectGroupOperation.Group(alpha(ObjectGroupState.RETIRED)));
  }

  /** The host renamed a group no longer held, deleted since or never committed: nothing to tell. */
  @Test
  void aRenameOfAGroupNotHeldIsNotAnnounced() {
    assertThat(announced(withRowChanges(false, false, false, false, false, true), NOT_HELD))
        .isEmpty();
  }

  private static List<ObjectGroupOperation> announced(
      GroupWideChange change, HeldObjectGroup group) {
    return ObjectGroupAnnouncementPolicy.operations(change, group, NO_MEMBERS);
  }

  private static GroupWideChange groupWide(
      boolean endsMemberships, boolean clearsGone, boolean recordsGone) {
    return new GroupWideChange(SOURCE, ALPHA, endsMemberships, clearsGone, recordsGone);
  }

  /** A change to the whole group as it took effect, in a step in which its row changed too. */
  private static GroupWideChange withRowChanges(
      boolean endsMemberships,
      boolean clearsGone,
      boolean recordsGone,
      boolean groupCreated,
      boolean groupDeleted,
      boolean groupRenamed) {
    return new GroupWideChange(
        SOURCE,
        ALPHA,
        endsMemberships,
        Set.of(),
        clearsGone,
        recordsGone,
        new GroupRowChanges(groupCreated, groupDeleted, groupRenamed),
        false);
  }

  private static MembershipChange joined(String objectId) {
    return new MembershipChange(SOURCE, ALPHA, objectId, true);
  }

  private static MembershipChange left(String objectId) {
    return new MembershipChange(SOURCE, ALPHA, objectId, false);
  }

  private static ObjectGroup alpha(ObjectGroupState state) {
    return new ObjectGroup(ALPHA_ID, ALPHA, "Alpha", state, true);
  }
}
