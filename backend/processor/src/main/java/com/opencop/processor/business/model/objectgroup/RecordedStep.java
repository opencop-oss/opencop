// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.objectgroup;

import java.util.List;

/**
 * What one step of a batch changed, as it took effect.
 *
 * @param groupWideChanges its changes to whole groups: a group counts as having memberships ended
 *     only when some ended, and as no longer recorded gone, or as recorded gone, only when that
 *     record was removed or written
 * @param memberships the Memberships it then started or ended one by one, in order: those a member
 *     list left out, then its joins and leaves
 * @param leftOutToHide the Memberships it ended in the groups whose first ending was a member list
 *     asking to hide what it leaves orphaned, an empty list's among them, though it ends every
 *     membership of its group at once rather than one by one
 */
public record RecordedStep(
    List<GroupWideChange> groupWideChanges,
    List<MembershipChange> memberships,
    List<MembershipChange> leftOutToHide) {

  public RecordedStep {
    groupWideChanges = List.copyOf(groupWideChanges);
    memberships = List.copyOf(memberships);
    leftOutToHide = List.copyOf(leftOutToHide);
  }
}
