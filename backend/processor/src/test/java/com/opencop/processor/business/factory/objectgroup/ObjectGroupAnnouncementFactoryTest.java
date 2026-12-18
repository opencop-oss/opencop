// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.factory.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupOperation;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.processor.business.model.objectgroup.GroupMembers;
import com.opencop.processor.business.model.objectgroup.GroupRowChanges;
import com.opencop.processor.business.model.objectgroup.GroupWideChange;
import com.opencop.processor.business.model.objectgroup.HeldObjectGroup;
import com.opencop.processor.business.model.objectgroup.MembershipChange;
import com.opencop.processor.business.model.objectgroup.RecordedStep;
import com.opencop.processor.business.model.objectgroup.RecordedSteps;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ObjectGroupAnnouncementFactoryTest {

  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000c01");
  private static final UUID OTHER_SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000c02");
  private static final UUID ALPHA_ID = UUID.fromString("00000000-0000-4000-8000-000000000c11");
  private static final String ALPHA = "group-alpha";
  private static final String UNHELD = "unheld";
  private static final long REVISION = 4;
  private static final HeldObjectGroup HELD_ALPHA =
      new HeldObjectGroup(SOURCE, ALPHA_ID, ALPHA, "Alpha", true, ObjectGroupState.ACTIVE);

  @Test
  void eachChangedSourceIsAnnouncedAtItsRevisionWithItsOperations() {
    var recorded = recorded(step(List.of(), List.of(joined("object-1", ALPHA))));

    assertThat(ObjectGroupAnnouncementFactory.announcements(recorded))
        .containsExactly(announcement(SOURCE, new ObjectGroupOperation.Joined("object-1", ALPHA)));
  }

  /** Every source whose revision rose is announced, so announced revisions follow each other. */
  @Test
  void aSourceChangedInNoWayABrowserSeesIsAnnouncedWithoutOperations() {
    var recorded = recorded(step(List.of(), List.of(joined("object-1", UNHELD))));

    assertThat(ObjectGroupAnnouncementFactory.announcements(recorded))
        .containsExactly(announcement(SOURCE));
  }

  /** A member list ends what it leaves out one Membership at a time, then joins the others. */
  @Test
  void aStepsMembershipsFollowItsChangesToWholeGroups() {
    var listed =
        new GroupWideChange(
            SOURCE, ALPHA, true, Set.of("object-1"), false, false, GroupRowChanges.NONE, false);
    var recorded =
        recorded(
            step(List.of(listed), List.of(left("object-2", ALPHA), joined("object-1", ALPHA))));

    assertThat(ObjectGroupAnnouncementFactory.announcements(recorded))
        .containsExactly(
            announcement(
                SOURCE,
                new ObjectGroupOperation.Left("object-2", ALPHA),
                new ObjectGroupOperation.Joined("object-1", ALPHA)));
  }

  @Test
  void aGroupTheHostCreatedIsAnnouncedWithTheMembershipsRecordedForIt() {
    var created =
        new GroupWideChange(
            SOURCE,
            ALPHA,
            false,
            Set.of(),
            false,
            false,
            GroupRowChanges.NONE.withCreated(),
            false);
    var recorded =
        new RecordedSteps(
            List.of(step(List.of(created), List.of())),
            List.of(HELD_ALPHA),
            List.of(new GroupMembers(SOURCE, ALPHA, List.of("object-1"))),
            Map.of(SOURCE, REVISION));

    assertThat(ObjectGroupAnnouncementFactory.announcements(recorded))
        .containsExactly(
            announcement(
                SOURCE,
                new ObjectGroupOperation.Group(alpha(ObjectGroupState.ACTIVE)),
                new ObjectGroupOperation.Members(ALPHA, List.of("object-1"))));
  }

  @Test
  void stepsAreAnnouncedInTheirOrderAndEachSourceOnItsOwn() {
    var heldOther =
        new HeldObjectGroup(
            OTHER_SOURCE, UUID.randomUUID(), ALPHA, "Other", false, ObjectGroupState.ACTIVE);
    var recorded =
        new RecordedSteps(
            List.of(
                step(List.of(), List.of(joined("object-1", ALPHA))),
                step(
                    List.of(new GroupWideChange(SOURCE, ALPHA, true, false, true)),
                    List.of(new MembershipChange(OTHER_SOURCE, ALPHA, "object-9", true))),
                step(List.of(new GroupWideChange(SOURCE, ALPHA, false, true, false)), List.of()),
                step(List.of(), List.of(joined("object-2", ALPHA)))),
            List.of(HELD_ALPHA, heldOther),
            List.of(),
            Map.of(SOURCE, REVISION, OTHER_SOURCE, REVISION));

    assertThat(ObjectGroupAnnouncementFactory.announcements(recorded))
        .containsExactlyInAnyOrder(
            announcement(
                SOURCE,
                new ObjectGroupOperation.Joined("object-1", ALPHA),
                new ObjectGroupOperation.Emptied(ALPHA),
                new ObjectGroupOperation.Group(alpha(ObjectGroupState.RETIRED)),
                new ObjectGroupOperation.Group(alpha(ObjectGroupState.ACTIVE)),
                new ObjectGroupOperation.Joined("object-2", ALPHA)),
            announcement(OTHER_SOURCE, new ObjectGroupOperation.Joined("object-9", ALPHA)));
  }

  private static RecordedSteps recorded(RecordedStep step) {
    return new RecordedSteps(
        List.of(step), List.of(HELD_ALPHA), List.of(), Map.of(SOURCE, REVISION));
  }

  private static RecordedStep step(
      List<GroupWideChange> groupWideChanges, List<MembershipChange> memberships) {
    return new RecordedStep(groupWideChanges, memberships, List.of());
  }

  private static MembershipChange joined(String objectId, String groupKey) {
    return new MembershipChange(SOURCE, groupKey, objectId, true);
  }

  private static MembershipChange left(String objectId, String groupKey) {
    return new MembershipChange(SOURCE, groupKey, objectId, false);
  }

  private static ObjectGroup alpha(ObjectGroupState state) {
    return new ObjectGroup(ALPHA_ID, ALPHA, "Alpha", state, true);
  }

  private static ObjectGroupAnnouncement announcement(
      UUID source, ObjectGroupOperation... operations) {
    return new ObjectGroupAnnouncement(source, REVISION, List.of(operations));
  }
}
