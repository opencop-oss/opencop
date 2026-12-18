// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.policy.objectgroup;

import com.opencop.core.sdk.model.objectgroup.ObjectGroupOperation;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.processor.business.model.objectgroup.GroupWideChange;
import com.opencop.processor.business.model.objectgroup.HeldObjectGroup;
import com.opencop.processor.business.model.objectgroup.MembershipChange;
import java.util.ArrayList;
import java.util.List;

/**
 * What a recorded change announces: the operations a browser applies to what it holds of a source's
 * Object Groups.
 *
 * <p>Only groups the host holds and has not deleted are announced, so every Membership a browser
 * receives belongs to a group it knows, and a group the host deleted is removed. A change announces
 * what took effect, never what it asked for. The host's records of its creates, renames and deletes
 * are checked against the group's committed row, which decides: a create or delete whose commit
 * failed is not announced, and a rename whose commit failed tells of the group as it stands.
 */
public final class ObjectGroupAnnouncementPolicy {

  private ObjectGroupAnnouncementPolicy() {}

  /**
   * What one change to a whole group announces.
   *
   * @param group the group's committed row, or null when the host holds no group under the key
   * @param createdMembers the Memberships recorded for the group, read when the host created it
   */
  public static List<ObjectGroupOperation> operations(
      GroupWideChange change, HeldObjectGroup group, List<String> createdMembers) {
    if (group == null) {
      // No group stands under the key: the host's deletion of the group held.
      return change.row().deleted()
          ? List.of(new ObjectGroupOperation.GroupRemoved(change.groupKey()))
          : List.of();
    }
    if (change.row().created()) {
      // A group stands under the key, so the host's create of a new group held.
      // The group and its members replace whatever a browser held under the key, so they stand
      // for everything else the step did to the group as a whole, a deletion before it included.
      return List.of(
          new ObjectGroupOperation.Group(group.in(ObjectGroupState.of(change.recordsGone()))),
          new ObjectGroupOperation.Members(change.groupKey(), createdMembers));
    }
    var announced = new ArrayList<ObjectGroupOperation>();
    if (change.endsEveryMembership()) {
      // A member list ends memberships one by one instead, as the step's memberships list them.
      announced.add(new ObjectGroupOperation.Emptied(change.groupKey()));
    }
    if (changedState(change)) {
      var state = ObjectGroupState.of(change.recordsGone());
      announced.add(new ObjectGroupOperation.Group(group.in(state)));
    } else if (change.row().renamed()) {
      // The host may have renamed it again later in the batch, so it goes as it stands, last name
      // and
      // all; a rename whose commit failed tells the group as it was, which changes nothing.
      announced.add(new ObjectGroupOperation.Group(group.asItStands()));
    }
    return announced;
  }

  /**
   * What one Membership started or ended announces.
   *
   * @param group the committed row of the Membership's group, or null when the host holds none
   */
  public static List<ObjectGroupOperation> operations(
      MembershipChange membership, HeldObjectGroup group) {
    if (group == null) {
      // It waits for its group unseen: the host's create of the group sends it with the members.
      return List.of();
    }
    if (membership.joined()) {
      return List.of(new ObjectGroupOperation.Joined(membership.objectId(), membership.groupKey()));
    }
    return List.of(new ObjectGroupOperation.Left(membership.objectId(), membership.groupKey()));
  }

  /**
   * Forgetting a group was gone makes it active, and recording it gone retires it. Doing both in
   * one step leaves it retired, as it was.
   */
  private static boolean changedState(GroupWideChange change) {
    return change.clearsGone() != change.recordsGone();
  }
}
