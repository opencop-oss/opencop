// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.livemap;

import com.opencop.core.sdk.model.provenance.FeatureProvenance;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.processor.business.model.livemap.HideRequest;
import com.opencop.processor.business.model.objectgroup.MembershipChange;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Which memberships the member lists of one raw batch ended, followed group by group through the
 * Group Changes its records reported, in the batch's order, so that what a list asking to hide what
 * it leaves orphaned ended is asked where that list stands.
 *
 * <p>A member list ends the memberships of the objects it leaves out that are members just before
 * it. Of those the batch made members itself, by joining or listing them, the batch knows which
 * list ended each: {@link #reported} asks them as the list comes. Of those held before the batch,
 * only recording it tells, and only the group's first list can end one the batch never named, a
 * later list finding it ended already: {@link #endedByFirstLists} asks those of what recording
 * reported where that first list stands. What recording reports of an object the batch named is
 * left to {@link #reported}, which knows which list, if any, ended it.
 *
 * <p>The host's own records of a group, such as its deletion, are not followed, nor whether a
 * change counted: the store records no join to a group recorded gone, and none of the changes of a
 * source its connection no longer holds. An object a list leaves out after such a deletion or join
 * is then asked as though the list had ended its membership: being in no group of the source, it
 * leaves the map as the list asks, as an object a record names to hide would.
 */
final class MemberListEndings {

  private static final Logger log = LoggerFactory.getLogger(MemberListEndings.class);

  private final Map<ListedGroup, GroupMemberships> groups = new HashMap<>();

  /**
   * Follows one record's Group Changes, in their order.
   *
   * @param at where the record stands in the batch, which a member list of it takes
   * @return the request to hide what its member lists asking it ended of the objects the batch made
   *     members, if they ended any
   */
  Optional<HideRequest> reported(UUID sourceId, List<GroupChange> changes, ListedAt at) {
    var ended = new LinkedHashSet<String>();
    for (var change : changes) {
      switch (change) {
        case GroupChange.Join join -> group(sourceId, join.groupKey()).joined(join.objectId());
        case GroupChange.Leave leave -> group(sourceId, leave.groupKey()).left(leave.objectId());
        case GroupChange.Retire retire -> group(sourceId, retire.groupKey()).retired();
        case GroupChange.Members list -> {
          var endedByList = group(sourceId, list.groupKey()).listed(list, at);
          if (list.orphans() == GroupChange.Orphans.HIDE) {
            ended.addAll(endedByList);
          }
        }
      }
    }
    if (ended.isEmpty()) {
      return Optional.empty();
    }
    return Optional.of(new HideRequest(sourceId, ended, at.provenance(), at.sequence()));
  }

  /**
   * What recording the batch reported its member lists asking to hide what they leave orphaned
   * ended of the memberships held before it, as requests where the first list of each group stands:
   * those of objects the batch never named in the group, which only that list can have ended.
   *
   * @param ended the memberships recording reported for the groups whose first ending was such a
   *     list
   */
  List<HideRequest> endedByFirstLists(List<MembershipChange> ended) {
    var neverNamed = new LinkedHashMap<ListedGroup, Set<String>>();
    for (var membership : ended) {
      var group = new ListedGroup(membership.source(), membership.groupKey());
      var memberships = groups.get(group);
      if (memberships == null || !memberships.named.contains(membership.objectId())) {
        neverNamed.computeIfAbsent(group, _ -> new LinkedHashSet<>()).add(membership.objectId());
      }
    }
    var requests = new ArrayList<HideRequest>();
    neverNamed.forEach(
        (group, objectIds) -> {
          var memberships = groups.get(group);
          if (memberships == null || !memberships.firstListHides()) {
            log.warn(
                "No first member list of the batch asked to hide the {} objects group {} of source"
                    + " {} ended; not hidden",
                objectIds.size(),
                group.groupKey(),
                group.sourceId());
            return;
          }
          var first = memberships.firstList;
          requests.add(
              new HideRequest(group.sourceId(), objectIds, first.provenance(), first.sequence()));
        });
    return requests;
  }

  private GroupMemberships group(UUID sourceId, String groupKey) {
    return groups.computeIfAbsent(new ListedGroup(sourceId, groupKey), _ -> new GroupMemberships());
  }

  /**
   * Where a record reporting Group Changes stands in the batch, and its provenance, which the
   * revisions taking off what its member lists ended carry.
   */
  record ListedAt(FeatureProvenance provenance, int sequence) {}

  /** A group of a source the batch's records named. */
  private record ListedGroup(UUID sourceId, String groupKey) {}

  /** What the batch made of one group's memberships so far. */
  private static final class GroupMemberships {

    /** The objects the batch made members, by joining or listing them, not ended since. */
    private final Set<String> members = new LinkedHashSet<>();

    /** Every object the batch joined, made leave or listed in the group. */
    private final Set<String> named = new HashSet<>();

    /** Where the group's first member list stands; null before it. */
    private ListedAt firstList;

    private boolean firstListAsksToHide;

    void joined(String objectId) {
      members.add(objectId);
      named.add(objectId);
    }

    void left(String objectId) {
      members.remove(objectId);
      named.add(objectId);
    }

    void retired() {
      members.clear();
    }

    /** The objects the batch made members that the list ends, which then lists the group. */
    Set<String> listed(GroupChange.Members list, ListedAt at) {
      if (firstList == null) {
        firstList = at;
        firstListAsksToHide = list.orphans() == GroupChange.Orphans.HIDE;
      }
      var ended = new LinkedHashSet<String>();
      for (var member : members) {
        if (!list.objectIds().contains(member)) {
          ended.add(member);
        }
      }
      members.clear();
      members.addAll(list.objectIds());
      named.addAll(list.objectIds());
      return ended;
    }

    boolean firstListHides() {
      return firstList != null && firstListAsksToHide;
    }
  }
}
