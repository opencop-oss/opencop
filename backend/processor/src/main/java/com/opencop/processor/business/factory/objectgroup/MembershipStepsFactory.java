// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.factory.objectgroup;

import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.processor.business.model.objectgroup.GroupWideChange;
import com.opencop.processor.business.model.objectgroup.MembershipChanges;
import com.opencop.processor.business.model.objectgroup.ObjectGroupHostRecord;
import com.opencop.processor.business.model.objectgroup.ObjectGroupMessage;
import com.opencop.processor.business.model.objectgroup.ReportedGroupChanges;
import com.opencop.processor.business.policy.objectgroup.ObjectGroupMembershipPolicy;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Nets a batch's Group Changes and the host's group records into the steps the membership store
 * records one after the other.
 *
 * <p>Messages apply in the order they came, and only to memberships of the message's own source. A
 * membership is recorded whether or not the host holds its group yet. Within a step, the last
 * change to a membership wins, so a join followed by a leave leaves the object out of the group,
 * and a change followed by its group's retirement or deletion is dropped, the ending removing the
 * membership anyway. A member list ends the memberships of the objects it leaves out in the same
 * way, and joins those it lists. What happens to a whole group is the {@link
 * ObjectGroupMembershipPolicy}'s to say.
 *
 * <p>A step's joins are checked against whether their group is recorded gone once the step's
 * group-wide changes applied, which is exact while nothing changes that between a join and the
 * step's end. Only a reactivation does so without ending memberships, so a reactivation following a
 * join to its group starts the next step: the join then counts exactly when it would have, had the
 * reactivation come in a later batch.
 */
public final class MembershipStepsFactory {

  private MembershipStepsFactory() {}

  /** The batch's steps, in the order they apply; none for a batch without Object Group messages. */
  public static List<MembershipChanges> steps(List<ObjectGroupMessage> messages) {
    var steps = new ArrayList<MembershipChanges>();
    var step = new Step();
    for (var message : messages) {
      var source = message.source();
      switch (message) {
        case ReportedGroupChanges reported -> {
          for (var change : reported.changes()) {
            step.apply(source, change);
          }
        }
        case ObjectGroupHostRecord hostRecord -> {
          var group = new GroupKey(source, hostRecord.groupKey());
          if (hostRecord.kind().isCreate() && step.joins(group)) {
            steps.add(step.changes());
            step = new Step();
          }
          step.apply(group, hostRecord.kind());
        }
      }
    }
    if (!step.isEmpty()) {
      steps.add(step.changes());
    }
    return steps;
  }

  /** The changes of one step, netted as they come. */
  private static final class Step {

    private final Map<MembershipKey, GroupChange> memberships = new LinkedHashMap<>();
    private final Map<GroupKey, GroupWideChange> groupWideChanges = new LinkedHashMap<>();

    void apply(UUID source, GroupChange change) {
      switch (change) {
        case GroupChange.Join join ->
            memberships.put(new MembershipKey(source, join.groupKey(), join.objectId()), join);
        case GroupChange.Leave leave ->
            memberships.put(new MembershipKey(source, leave.groupKey(), leave.objectId()), leave);
        case GroupChange.Retire retire -> {
          var group = new GroupKey(source, retire.groupKey());
          endMemberships(group);
          groupWideChanges.put(group, ObjectGroupMembershipPolicy.retired(groupWideChange(group)));
        }
        case GroupChange.Members listed -> {
          var group = new GroupKey(source, listed.groupKey());
          var members = listed.objectIds();
          memberships
              .keySet()
              .removeIf(
                  membership -> membership.isIn(group) && !members.contains(membership.objectId()));
          groupWideChanges.put(
              group,
              ObjectGroupMembershipPolicy.listed(
                  groupWideChange(group), members, listed.orphans()));
          for (var objectId : members) {
            memberships.put(
                new MembershipKey(source, listed.groupKey(), objectId),
                GroupChange.join(objectId, listed.groupKey()));
          }
        }
      }
    }

    /** Applies one of the host's records of what it did to the group. */
    void apply(GroupKey group, ObjectGroupHostRecord.Kind kind) {
      var before = groupWideChange(group);
      switch (kind) {
        case CREATED -> groupWideChanges.put(group, ObjectGroupMembershipPolicy.created(before));
        case REACTIVATED, REPEATED ->
            groupWideChanges.put(group, ObjectGroupMembershipPolicy.reactivated(before));
        case DELETED -> {
          endMemberships(group);
          groupWideChanges.put(group, ObjectGroupMembershipPolicy.deleted(before));
        }
        case ALREADY_DELETED -> {
          endMemberships(group);
          groupWideChanges.put(group, ObjectGroupMembershipPolicy.alreadyDeleted(before));
        }
        case RENAMED -> groupWideChanges.put(group, ObjectGroupMembershipPolicy.renamed(before));
      }
    }

    boolean joins(GroupKey group) {
      return memberships.entrySet().stream()
          .anyMatch(
              membership ->
                  membership.getKey().isIn(group)
                      && membership.getValue() instanceof GroupChange.Join);
    }

    boolean isEmpty() {
      return memberships.isEmpty() && groupWideChanges.isEmpty();
    }

    MembershipChanges changes() {
      var bySource = new LinkedHashMap<UUID, List<GroupChange>>();
      memberships.forEach(
          (membership, change) ->
              bySource.computeIfAbsent(membership.source(), _ -> new ArrayList<>()).add(change));
      return new MembershipChanges(List.copyOf(groupWideChanges.values()), bySource);
    }

    private void endMemberships(GroupKey group) {
      memberships.keySet().removeIf(membership -> membership.isIn(group));
    }

    private GroupWideChange groupWideChange(GroupKey group) {
      return groupWideChanges.getOrDefault(
          group, GroupWideChange.none(group.source(), group.groupKey()));
    }
  }

  private record MembershipKey(UUID source, String groupKey, String objectId) {

    boolean isIn(GroupKey group) {
      return source.equals(group.source()) && groupKey.equals(group.groupKey());
    }
  }

  private record GroupKey(UUID source, String groupKey) {}
}
