// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.objectgroup;

import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * What a batch does to one of a source's Object Groups as a whole rather than to one membership,
 * applied in this order. A group recorded gone upstream has a Group Observation, which the {@code
 * clearsGone} and {@code recordsGone} flags remove and write.
 *
 * @param endsMemberships whether the memberships in the group recorded so far end, but those of
 *     {@code keptMembers}
 * @param keptMembers the objects whose memberships do not end with the others, as the group's
 *     member list keeps them; empty when every membership ends, or none does
 * @param clearsGone whether the group's Group Observation is removed: it stops being recorded gone
 * @param recordsGone whether a Group Observation is then written, which holds only while the host
 *     holds the group, and keeps the time it was first recorded unless {@code clearsGone}
 * @param row what happened to the group's own row under the key within the step
 * @param hidesLeftOut whether the first of the batch's endings of the group's memberships was a
 *     member list asking to hide what it leaves orphaned, so that the memberships it ends are
 *     reported for the batch to tell those that list ended
 */
public record GroupWideChange(
    UUID source,
    String groupKey,
    boolean endsMemberships,
    Set<String> keptMembers,
    boolean clearsGone,
    boolean recordsGone,
    GroupRowChanges row,
    boolean hidesLeftOut) {

  public GroupWideChange {
    Objects.requireNonNull(source, "source");
    Objects.requireNonNull(groupKey, "groupKey");
    Objects.requireNonNull(row, "row");
    keptMembers = Set.copyOf(keptMembers);
    if (!endsMemberships && !keptMembers.isEmpty()) {
      throw new IllegalArgumentException("Only a change that ends memberships keeps members");
    }
    if (!endsMemberships && hidesLeftOut) {
      throw new IllegalArgumentException("Only a change that ends memberships hides what it ends");
    }
  }

  /**
   * A change of the memberships and the Group Observation only, which ends every membership in the
   * group if it ends any.
   */
  public GroupWideChange(
      UUID source,
      String groupKey,
      boolean endsMemberships,
      boolean clearsGone,
      boolean recordsGone) {
    this(
        source,
        groupKey,
        endsMemberships,
        Set.of(),
        clearsGone,
        recordsGone,
        GroupRowChanges.NONE,
        false);
  }

  /**
   * Whether it ends every membership in the group at once, as a retirement or a deletion does,
   * rather than only those of the objects a member list leaves out.
   */
  public boolean endsEveryMembership() {
    return endsMemberships && keptMembers.isEmpty();
  }

  /**
   * Whether, as it took effect, it changed what a browser may hold: a row of the group's
   * memberships or Group Observation, or the group's own row, created, deleted or renamed.
   */
  public boolean changedAnything() {
    return endsMemberships || clearsGone || recordsGone || row.any();
  }

  /** The group before a batch changed it as a whole. */
  public static GroupWideChange none(UUID source, String groupKey) {
    return new GroupWideChange(source, groupKey, false, false, false);
  }
}
