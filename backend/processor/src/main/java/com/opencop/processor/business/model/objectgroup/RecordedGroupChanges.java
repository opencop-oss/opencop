// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.objectgroup;

import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import java.util.List;

/**
 * What recording a batch's Group Changes yields, for its caller to act on once it committed them.
 *
 * @param announcements each changed source's announcement, with the operations a browser applies
 * @param leftOutToHide the Memberships ended in the groups whose first ending was a member list
 *     asking to hide what it leaves orphaned, in order
 */
public record RecordedGroupChanges(
    List<ObjectGroupAnnouncement> announcements, List<MembershipChange> leftOutToHide) {

  /** A batch with nothing to record. */
  public static final RecordedGroupChanges NONE = new RecordedGroupChanges(List.of(), List.of());

  public RecordedGroupChanges {
    announcements = List.copyOf(announcements);
    leftOutToHide = List.copyOf(leftOutToHide);
  }
}
