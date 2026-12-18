// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.policy.objectgroup;

import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.processor.business.model.objectgroup.GroupWideChange;
import com.opencop.processor.ports.gateway.objectgroup.ObjectGroupMembershipStore;
import java.util.HashSet;
import java.util.Set;

/**
 * What retiring, creating, renaming, deleting an Object Group or listing its members does to it as
 * a whole, after what a batch already did to it.
 *
 * <p>Retiring or deleting a group ends every membership in it, and a member list those of the
 * objects it leaves out; only a member list asking to hide those it leaves orphaned touches the
 * group's objects. The membership store cannot tell which of a step's endings ended which
 * membership, so the group's change says only whether the first of them was such a list: the
 * memberships the step ended are then reported, and the batch, which knows which objects each of
 * its records named, tells those that list ended, the ones it never named. Whether a later join
 * counts depends on whether the group is recorded gone at the time, which is the membership store's
 * to read: see {@link ObjectGroupMembershipStore#recordSteps}. That the host created, deleted or
 * renamed the group in the batch is kept through what follows, so the group's committed row can
 * decide what browsers learn.
 */
public final class ObjectGroupMembershipPolicy {

  private ObjectGroupMembershipPolicy() {}

  /**
   * The group is gone upstream: its memberships end and it is recorded gone, keeping the time it
   * first was unless the batch forgot that before.
   */
  public static GroupWideChange retired(GroupWideChange before) {
    return new GroupWideChange(
        before.source(),
        before.groupKey(),
        true,
        Set.of(),
        before.clearsGone(),
        true,
        before.row(),
        before.hidesLeftOut());
  }

  /**
   * The host made a new group under the key: as when it found the group there, the key is no longer
   * recorded gone, and the batch's ended memberships stay ended.
   */
  public static GroupWideChange created(GroupWideChange before) {
    return new GroupWideChange(
        before.source(),
        before.groupKey(),
        before.endsMemberships(),
        before.keptMembers(),
        true,
        false,
        before.row().withCreated(),
        before.hidesLeftOut());
  }

  /**
   * The host created the group, and found it there: it is no longer recorded gone. Memberships the
   * batch already ended stay ended.
   */
  public static GroupWideChange reactivated(GroupWideChange before) {
    return new GroupWideChange(
        before.source(),
        before.groupKey(),
        before.endsMemberships(),
        before.keptMembers(),
        true,
        false,
        before.row(),
        before.hidesLeftOut());
  }

  /**
   * The host deleted the group: as when it found none, the memberships recorded under the key end,
   * and it is no longer recorded gone.
   */
  public static GroupWideChange deleted(GroupWideChange before) {
    return new GroupWideChange(
        before.source(),
        before.groupKey(),
        true,
        Set.of(),
        true,
        false,
        before.row().withDeleted(),
        before.hidesLeftOut());
  }

  /**
   * The host found no group to delete under the key: what the batch recorded under it still goes.
   * Its memberships end, and it is no longer recorded gone.
   */
  public static GroupWideChange alreadyDeleted(GroupWideChange before) {
    return new GroupWideChange(
        before.source(),
        before.groupKey(),
        true,
        Set.of(),
        true,
        false,
        before.row(),
        before.hidesLeftOut());
  }

  /** The host renamed the group: nothing changes of its memberships or of whether it is gone. */
  public static GroupWideChange renamed(GroupWideChange before) {
    return new GroupWideChange(
        before.source(),
        before.groupKey(),
        before.endsMemberships(),
        before.keptMembers(),
        before.clearsGone(),
        before.recordsGone(),
        before.row().withRenamed(),
        before.hidesLeftOut());
  }

  /**
   * The mapper listed the group's members: the memberships of the objects it leaves out end, and
   * those the batch already ended stay ended. The listed objects' own joins follow it. What it ends
   * is hidden should it be orphaned when the list asks it; whether the step's endings are reported
   * for that follows from the group's first ending.
   */
  public static GroupWideChange listed(
      GroupWideChange before, Set<String> members, GroupChange.Orphans orphans) {
    var kept = new HashSet<>(members);
    if (before.endsMemberships()) {
      kept.retainAll(before.keptMembers());
    }
    return new GroupWideChange(
        before.source(),
        before.groupKey(),
        true,
        kept,
        before.clearsGone(),
        before.recordsGone(),
        before.row(),
        before.endsMemberships() ? before.hidesLeftOut() : orphans == GroupChange.Orphans.HIDE);
  }
}
