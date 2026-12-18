// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.factory.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.entry;

import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.processor.business.model.objectgroup.GroupRowChanges;
import com.opencop.processor.business.model.objectgroup.GroupWideChange;
import com.opencop.processor.business.model.objectgroup.MembershipChanges;
import com.opencop.processor.business.model.objectgroup.ObjectGroupHostRecord;
import com.opencop.processor.business.model.objectgroup.ObjectGroupMessage;
import com.opencop.processor.business.model.objectgroup.ReportedGroupChanges;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class MembershipStepsFactoryTest {

  private static final UUID SOURCE = UUID.fromString("7a1c6f0e-3b2d-4c5e-8f9a-0b1c2d3e4f5a");
  private static final UUID OTHER_SOURCE = UUID.fromString("1f2e3d4c-5b6a-4978-8695-a4b3c2d1e0f9");
  private static final String OBJECT_ID = "OBJECT-1";
  private static final String OTHER_OBJECT_ID = "OBJECT-2";
  private static final String ALPHA = "group-alpha";
  private static final String BRAVO = "group-bravo";
  private static final String NOT_CREATED = "not-created-yet";

  private static final GroupWideChange ALPHA_RETIRED = groupWide(ALPHA, true, false, true);
  private static final GroupWideChange ALPHA_DELETED =
      withRowChanges(ALPHA, true, true, false, false, true);
  private static final GroupWideChange ALPHA_REACTIVATED = groupWide(ALPHA, false, true, false);

  @Test
  void theLastChangeToAMembershipDecidesItsNetEffect() {
    var changes =
        oneStep(
            message(SOURCE, GroupChange.join(OBJECT_ID, ALPHA)),
            message(
                SOURCE, GroupChange.leave(OBJECT_ID, ALPHA), GroupChange.join(OBJECT_ID, BRAVO)));

    assertThat(changes.groupWideChanges()).isEmpty();
    assertThat(changes.memberships())
        .containsExactly(
            entry(
                SOURCE,
                List.of(GroupChange.leave(OBJECT_ID, ALPHA), GroupChange.join(OBJECT_ID, BRAVO))));
  }

  @Test
  void membershipsOfDifferentSourcesNeverCancelOut() {
    var changes =
        oneStep(
            message(SOURCE, GroupChange.join(OBJECT_ID, ALPHA)),
            message(OTHER_SOURCE, GroupChange.leave(OBJECT_ID, ALPHA)));

    assertThat(changes.memberships())
        .containsExactly(
            entry(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA))),
            entry(OTHER_SOURCE, List.of(GroupChange.leave(OBJECT_ID, ALPHA))));
  }

  /** A membership is recorded whether or not the host holds its group yet. */
  @Test
  void aJoinToAGroupNoIntegrationCreatedIsKept() {
    var changes = oneStep(message(SOURCE, GroupChange.join(OBJECT_ID, NOT_CREATED)));

    assertThat(changes.memberships())
        .containsExactly(entry(SOURCE, List.of(GroupChange.join(OBJECT_ID, NOT_CREATED))));
  }

  @Test
  void aRetirementEndsItsGroupRecordsItGoneAndDropsTheChangesToItBeforeIt() {
    var changes =
        oneStep(
            message(
                SOURCE,
                GroupChange.join(OBJECT_ID, ALPHA),
                GroupChange.join(OTHER_OBJECT_ID, BRAVO)),
            message(SOURCE, GroupChange.retire(ALPHA)));

    assertThat(changes.groupWideChanges()).containsExactly(ALPHA_RETIRED);
    assertThat(changes.memberships())
        .containsExactly(entry(SOURCE, List.of(GroupChange.join(OTHER_OBJECT_ID, BRAVO))));
  }

  @Test
  void aDeletionEndsItsGroupForgetsItWasGoneAndDropsTheChangesToItBeforeIt() {
    var changes =
        oneStep(message(SOURCE, GroupChange.join(OBJECT_ID, ALPHA)), deleted(SOURCE, ALPHA));

    assertThat(changes.groupWideChanges()).containsExactly(ALPHA_DELETED);
    assertThat(changes.memberships()).isEmpty();
  }

  /**
   * A join after a retirement or a deletion is kept: whether it counts depends on whether the group
   * is recorded gone, which the membership store reads as it records the batch.
   */
  @Test
  void aJoinAfterAGroupEndedIsKeptForTheStoreToDecide() {
    var afterGoneUpstream =
        oneStep(
            message(SOURCE, GroupChange.retire(ALPHA)),
            message(SOURCE, GroupChange.join(OBJECT_ID, ALPHA)));
    var afterDeletion =
        oneStep(deleted(SOURCE, ALPHA), message(SOURCE, GroupChange.join(OBJECT_ID, ALPHA)));

    assertThat(afterGoneUpstream.groupWideChanges()).containsExactly(ALPHA_RETIRED);
    assertThat(afterGoneUpstream.memberships())
        .containsExactly(entry(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA))));
    assertThat(afterDeletion.groupWideChanges()).containsExactly(ALPHA_DELETED);
    assertThat(afterDeletion.memberships())
        .containsExactly(entry(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA))));
  }

  /** Each group changes once per step, as its changes would one after the other. */
  @Test
  void aGroupsChangesInAStepAddUpInOrder() {
    assertThat(oneStep(message(SOURCE, GroupChange.retire(ALPHA)), deleted(SOURCE, ALPHA)))
        .isEqualTo(new MembershipChanges(List.of(ALPHA_DELETED), Map.of()));
    assertThat(oneStep(deleted(SOURCE, ALPHA), message(SOURCE, GroupChange.retire(ALPHA))))
        .isEqualTo(
            new MembershipChanges(
                List.of(withRowChanges(ALPHA, true, true, true, false, true)), Map.of()));
    assertThat(oneStep(message(SOURCE, GroupChange.retire(ALPHA)), reactivated(SOURCE, ALPHA)))
        .isEqualTo(new MembershipChanges(List.of(groupWide(ALPHA, true, true, false)), Map.of()));
    assertThat(oneStep(reactivated(SOURCE, ALPHA), message(SOURCE, GroupChange.retire(ALPHA))))
        .isEqualTo(new MembershipChanges(List.of(groupWide(ALPHA, true, true, true)), Map.of()));
  }

  /**
   * Every create forgets the group was gone; only one that made a new group is the host's to tell.
   */
  @Test
  void aCreateIsKeptAsTheHostCreatingTheGroupOnlyWhenItMadeANewOne() {
    assertThat(oneStep(hostRecord(ALPHA, ObjectGroupHostRecord.Kind.CREATED)).groupWideChanges())
        .containsExactly(withRowChanges(ALPHA, false, true, false, true, false));
    assertThat(oneStep(hostRecord(ALPHA, ObjectGroupHostRecord.Kind.REPEATED)).groupWideChanges())
        .containsExactly(ALPHA_REACTIVATED);
  }

  /** A delete that found no group still ends what the processor recorded under its key. */
  @Test
  void aDeleteThatFoundNoGroupEndsItsMembershipsWithoutTheHostDeletingIt() {
    var changes = oneStep(hostRecord(ALPHA, ObjectGroupHostRecord.Kind.ALREADY_DELETED));

    assertThat(changes.groupWideChanges()).containsExactly(groupWide(ALPHA, true, true, false));
  }

  /**
   * A step keeps both that the host created a group under the key and that it deleted one, whatever
   * their order: which commit held, the group's row tells.
   */
  @Test
  void aStepKeepsEveryCreateAndDeleteTheHostMadeOfAGroup() {
    var created = hostRecord(ALPHA, ObjectGroupHostRecord.Kind.CREATED);

    assertThat(oneStep(created, deleted(SOURCE, ALPHA)).groupWideChanges())
        .containsExactly(withRowChanges(ALPHA, true, true, false, true, true));
    assertThat(oneStep(deleted(SOURCE, ALPHA), created).groupWideChanges())
        .containsExactly(withRowChanges(ALPHA, true, true, false, true, true));
    assertThat(
            oneStep(created, hostRecord(ALPHA, ObjectGroupHostRecord.Kind.REPEATED))
                .groupWideChanges())
        .containsExactly(withRowChanges(ALPHA, false, true, false, true, false));
  }

  /** A rename changes no membership, so it neither drops changes before it nor starts a step. */
  @Test
  void aRenameIsKeptAsTheHostRenamingTheGroup() {
    var changes =
        oneStep(
            message(SOURCE, GroupChange.join(OBJECT_ID, ALPHA)),
            hostRecord(ALPHA, ObjectGroupHostRecord.Kind.RENAMED));

    assertThat(changes.groupWideChanges())
        .containsExactly(
            new GroupWideChange(
                SOURCE,
                ALPHA,
                false,
                Set.of(),
                false,
                false,
                GroupRowChanges.NONE.withRenamed(),
                false));
    assertThat(changes.memberships())
        .containsExactly(entry(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA))));
  }

  /** Whatever a create did, a join to its group before it is read in the step before it. */
  @Test
  void everyCreateFollowingAJoinToItsGroupStartsTheNextStep() {
    for (var kind :
        List.of(ObjectGroupHostRecord.Kind.CREATED, ObjectGroupHostRecord.Kind.REPEATED)) {
      var steps =
          MembershipStepsFactory.steps(
              List.of(
                  message(SOURCE, GroupChange.join(OBJECT_ID, ALPHA)), hostRecord(ALPHA, kind)));

      assertThat(steps).as(kind.name()).hasSize(2);
    }
  }

  /** A reactivation forgets the group was gone and leaves its memberships as they are. */
  @Test
  void aReactivationOnlyForgetsItsGroupWasGone() {
    var changes =
        oneStep(
            message(SOURCE, GroupChange.leave(OBJECT_ID, ALPHA)),
            reactivated(SOURCE, ALPHA),
            message(SOURCE, GroupChange.join(OTHER_OBJECT_ID, ALPHA)));

    assertThat(changes.groupWideChanges()).containsExactly(ALPHA_REACTIVATED);
    assertThat(changes.memberships())
        .containsExactly(
            entry(
                SOURCE,
                List.of(
                    GroupChange.leave(OBJECT_ID, ALPHA),
                    GroupChange.join(OTHER_OBJECT_ID, ALPHA))));
  }

  /**
   * A join before a reactivation counts only if its group was not recorded gone at the time, which
   * the store reads before the reactivation applies, in the step before it.
   */
  @Test
  void aReactivationFollowingAJoinToItsGroupStartsTheNextStep() {
    var steps =
        MembershipStepsFactory.steps(
            List.of(
                message(
                    SOURCE,
                    GroupChange.join(OBJECT_ID, ALPHA),
                    GroupChange.join(OTHER_OBJECT_ID, BRAVO)),
                reactivated(SOURCE, ALPHA),
                message(SOURCE, GroupChange.join(OTHER_OBJECT_ID, ALPHA))));

    assertThat(steps)
        .containsExactly(
            new MembershipChanges(
                List.of(),
                Map.of(
                    SOURCE,
                    List.of(
                        GroupChange.join(OBJECT_ID, ALPHA),
                        GroupChange.join(OTHER_OBJECT_ID, BRAVO)))),
            new MembershipChanges(
                List.of(ALPHA_REACTIVATED),
                Map.of(SOURCE, List.of(GroupChange.join(OTHER_OBJECT_ID, ALPHA)))));
  }

  /** A join another group or a retirement already dropped needs no step of its own. */
  @Test
  void aReactivationAfterJoinsToOtherGroupsOrADroppedJoinStaysInTheStep() {
    var steps =
        MembershipStepsFactory.steps(
            List.of(
                message(
                    SOURCE,
                    GroupChange.join(OBJECT_ID, BRAVO),
                    GroupChange.join(OBJECT_ID, ALPHA),
                    GroupChange.retire(ALPHA)),
                message(OTHER_SOURCE, GroupChange.join(OBJECT_ID, ALPHA)),
                reactivated(SOURCE, ALPHA)));

    assertThat(steps).hasSize(1);
    assertThat(steps.getFirst().groupWideChanges())
        .containsExactly(groupWide(ALPHA, true, true, false));
  }

  /** A leave after its group ended is kept: it removes nothing, and repeating it is harmless. */
  @Test
  void aLeaveAfterARetirementIsKept() {
    var changes =
        oneStep(
            message(SOURCE, GroupChange.retire(ALPHA)),
            message(SOURCE, GroupChange.leave(OBJECT_ID, ALPHA)));

    assertThat(changes.memberships())
        .containsExactly(entry(SOURCE, List.of(GroupChange.leave(OBJECT_ID, ALPHA))));
  }

  /**
   * A member list ends the memberships of the objects it leaves out, those recorded and those the
   * step changed, and joins the objects it lists.
   */
  @Test
  void aMemberListEndsWhatItLeavesOutAndJoinsWhatItLists() {
    var changes =
        oneStep(
            message(
                SOURCE,
                GroupChange.join(OTHER_OBJECT_ID, ALPHA),
                GroupChange.join(OTHER_OBJECT_ID, BRAVO)),
            message(SOURCE, GroupChange.members(ALPHA, Set.of(OBJECT_ID))));

    assertThat(changes.groupWideChanges()).containsExactly(listedKeeping(OBJECT_ID));
    assertThat(changes.memberships())
        .containsExactly(
            entry(
                SOURCE,
                List.of(
                    GroupChange.join(OTHER_OBJECT_ID, BRAVO), GroupChange.join(OBJECT_ID, ALPHA))));
  }

  /** Changes after a member list apply on top of it, as they would in a later batch. */
  @Test
  void changesAfterAMemberListApplyOnTopOfIt() {
    var changes =
        oneStep(
            message(SOURCE, GroupChange.members(ALPHA, Set.of(OBJECT_ID))),
            message(
                SOURCE,
                GroupChange.leave(OBJECT_ID, ALPHA),
                GroupChange.join(OTHER_OBJECT_ID, ALPHA)));

    assertThat(changes.groupWideChanges()).containsExactly(listedKeeping(OBJECT_ID));
    assertThat(changes.memberships())
        .containsExactly(
            entry(
                SOURCE,
                List.of(
                    GroupChange.leave(OBJECT_ID, ALPHA),
                    GroupChange.join(OTHER_OBJECT_ID, ALPHA))));
  }

  /** An empty member list ends every membership of its group, as a retirement does. */
  @Test
  void anEmptyMemberListEndsEveryMembershipWithoutRecordingTheGroupGone() {
    var changes = oneStep(message(SOURCE, GroupChange.members(ALPHA, Set.of())));

    assertThat(changes.groupWideChanges()).containsExactly(groupWide(ALPHA, true, false, false));
    assertThat(changes.memberships()).isEmpty();
  }

  /** A member list asking to hide what it leaves orphaned says so of its group's change. */
  @Test
  void aMemberListHidingWhatItLeavesOutSaysSoOfItsGroupsChange() {
    var changes =
        oneStep(
            message(
                SOURCE, GroupChange.members(ALPHA, Set.of(OBJECT_ID), GroupChange.Orphans.HIDE)));

    assertThat(changes.groupWideChanges())
        .containsExactly(
            new GroupWideChange(
                SOURCE, ALPHA, true, Set.of(OBJECT_ID), false, false, GroupRowChanges.NONE, true));
  }

  /**
   * A group an extension empties, hiding what that leaves orphaned, then deletes, still hides them
   * when both reach one step: the deletion ends nothing more, and the group's first ending stays
   * the hiding list's.
   */
  @Test
  void aGroupEmptiedToHideItsOrphansThenDeletedInOneStepStillHidesThem() {
    var changes =
        oneStep(
            message(SOURCE, GroupChange.members(ALPHA, Set.of(), GroupChange.Orphans.HIDE)),
            deleted(SOURCE, ALPHA));

    assertThat(changes.groupWideChanges())
        .containsExactly(
            new GroupWideChange(
                SOURCE,
                ALPHA,
                true,
                Set.of(),
                true,
                false,
                new GroupRowChanges(false, true, false),
                true));
    assertThat(changes.memberships()).isEmpty();
  }

  /** A member list's joins are joins: a reactivation after them starts the next step. */
  @Test
  void aReactivationFollowingAMemberListStartsTheNextStep() {
    var steps =
        MembershipStepsFactory.steps(
            List.of(
                message(SOURCE, GroupChange.members(ALPHA, Set.of(OBJECT_ID))),
                reactivated(SOURCE, ALPHA)));

    assertThat(steps)
        .containsExactly(
            new MembershipChanges(
                List.of(listedKeeping(OBJECT_ID)),
                Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA)))),
            new MembershipChanges(List.of(ALPHA_REACTIVATED), Map.of()));
  }

  @Test
  void aBatchWithoutGroupMessagesHasNoSteps() {
    assertThat(MembershipStepsFactory.steps(List.of())).isEmpty();
  }

  private static MembershipChanges oneStep(ObjectGroupMessage... messages) {
    var steps = MembershipStepsFactory.steps(List.of(messages));
    assertThat(steps).hasSize(1);
    return steps.getFirst();
  }

  private static ReportedGroupChanges message(UUID source, GroupChange... changes) {
    return new ReportedGroupChanges(source, null, List.of(changes));
  }

  private static ObjectGroupHostRecord deleted(UUID source, String groupKey) {
    return new ObjectGroupHostRecord(source, groupKey, ObjectGroupHostRecord.Kind.DELETED);
  }

  private static ObjectGroupHostRecord hostRecord(
      String groupKey, ObjectGroupHostRecord.Kind kind) {
    return new ObjectGroupHostRecord(SOURCE, groupKey, kind);
  }

  private static ObjectGroupHostRecord reactivated(UUID source, String groupKey) {
    return new ObjectGroupHostRecord(source, groupKey, ObjectGroupHostRecord.Kind.REACTIVATED);
  }

  /** The change a member list keeping only the object makes to the group. */
  private static GroupWideChange listedKeeping(String objectId) {
    return new GroupWideChange(
        SOURCE, ALPHA, true, Set.of(objectId), false, false, GroupRowChanges.NONE, false);
  }

  /** A change to a whole group in a step in which its row was created or deleted. */
  private static GroupWideChange withRowChanges(
      String groupKey,
      boolean endsMemberships,
      boolean clearsGone,
      boolean recordsGone,
      boolean groupCreated,
      boolean groupDeleted) {
    return new GroupWideChange(
        SOURCE,
        groupKey,
        endsMemberships,
        Set.of(),
        clearsGone,
        recordsGone,
        new GroupRowChanges(groupCreated, groupDeleted, false),
        false);
  }

  private static GroupWideChange groupWide(
      String groupKey, boolean endsMemberships, boolean clearsGone, boolean recordsGone) {
    return new GroupWideChange(SOURCE, groupKey, endsMemberships, clearsGone, recordsGone);
  }
}
