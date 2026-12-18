// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.factory.objectgroup;

import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupOperation;
import com.opencop.processor.business.model.objectgroup.HeldObjectGroup;
import com.opencop.processor.business.model.objectgroup.RecordedSteps;
import com.opencop.processor.business.policy.objectgroup.ObjectGroupAnnouncementPolicy;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Builds the announcement of each source whose revision a batch's recorded steps raised, with the
 * operations its steps took effect as, in order. A source changed in no way a browser sees is
 * announced with none, so a source's announced revisions follow each other and a browser can tell
 * when one was lost. What each change announces is the {@link ObjectGroupAnnouncementPolicy}'s to
 * say.
 */
public final class ObjectGroupAnnouncementFactory {

  private ObjectGroupAnnouncementFactory() {}

  public static List<ObjectGroupAnnouncement> announcements(RecordedSteps recorded) {
    var held = new HashMap<GroupKey, HeldObjectGroup>();
    recorded
        .heldGroups()
        .forEach(group -> held.put(new GroupKey(group.source(), group.key()), group));
    var createdMembers = new HashMap<GroupKey, List<String>>();
    recorded
        .createdGroupMembers()
        .forEach(
            members ->
                createdMembers.put(
                    new GroupKey(members.source(), members.groupKey()), members.objectIds()));
    var operations = new HashMap<UUID, List<ObjectGroupOperation>>();
    for (var step : recorded.steps()) {
      for (var change : step.groupWideChanges()) {
        var key = new GroupKey(change.source(), change.groupKey());
        operationsOf(operations, change.source())
            .addAll(
                ObjectGroupAnnouncementPolicy.operations(
                    change, held.get(key), createdMembers.getOrDefault(key, List.of())));
      }
      for (var membership : step.memberships()) {
        var key = new GroupKey(membership.source(), membership.groupKey());
        operationsOf(operations, membership.source())
            .addAll(ObjectGroupAnnouncementPolicy.operations(membership, held.get(key)));
      }
    }
    var announcements = new ArrayList<ObjectGroupAnnouncement>();
    recorded
        .revisions()
        .forEach(
            (source, revision) ->
                announcements.add(
                    new ObjectGroupAnnouncement(
                        source, revision, operations.getOrDefault(source, List.of()))));
    return announcements;
  }

  private static List<ObjectGroupOperation> operationsOf(
      Map<UUID, List<ObjectGroupOperation>> operations, UUID source) {
    return operations.computeIfAbsent(source, _ -> new ArrayList<>());
  }

  private record GroupKey(UUID source, String key) {}
}
