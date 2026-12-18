// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.objectgroup;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * What recording a batch's steps did, committed together.
 *
 * @param steps each step as it took effect, in order
 * @param heldGroups the groups the steps changed that the host holds and has not deleted, as the
 *     host committed them
 * @param createdGroupMembers the Memberships recorded, once the steps applied, for each group the
 *     host created in them
 * @param revisions the new Object Group Revision of each source the steps changed
 */
public record RecordedSteps(
    List<RecordedStep> steps,
    List<HeldObjectGroup> heldGroups,
    List<GroupMembers> createdGroupMembers,
    Map<UUID, Long> revisions) {

  public RecordedSteps {
    steps = List.copyOf(steps);
    heldGroups = List.copyOf(heldGroups);
    createdGroupMembers = List.copyOf(createdGroupMembers);
    revisions = Map.copyOf(revisions);
  }

  /** Every step's changes to whole groups as they took effect, in order. */
  public List<GroupWideChange> groupWideChanges() {
    return steps.stream().flatMap(step -> step.groupWideChanges().stream()).toList();
  }

  /**
   * Every step's Memberships ended in the groups whose first ending was a member list asking to
   * hide what it leaves orphaned, in order.
   */
  public List<MembershipChange> leftOutToHide() {
    return steps.stream().flatMap(step -> step.leftOutToHide().stream()).toList();
  }
}
