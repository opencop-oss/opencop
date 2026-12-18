// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Group Changes reported by a capability of a source's connection, such as its on-connect action,
 * or by an extension operation managing it. Connect or Core publishes them on the raw topic under
 * the source's key, so the processor records them in order with the source's own messages, as it
 * does a mapper's. Its type header, which only the host sets, tells them apart from anything the
 * connection received. The source travels in the record's {@code opencop-source-id} header, as for
 * every raw record.
 *
 * <p>Each change names its kind by a stable word rather than a Java name: a record already in a
 * topic or a dead-letter topic must still be read when a class moves. A member list that hides what
 * it leaves orphaned says so by another; one that says nothing keeps them, as every list did before
 * a list could hide them.
 *
 * @param integrationId the integration whose capability or extension operation reported the
 *     changes; null in a record published before records named it
 */
public record GroupChangesReported(UUID integrationId, List<Change> changes) {

  public GroupChangesReported {
    changes = List.copyOf(Objects.requireNonNull(changes, "changes"));
  }

  public static GroupChangesReported of(UUID integrationId, List<GroupChange> groupChanges) {
    return new GroupChangesReported(
        Objects.requireNonNull(integrationId, "integrationId"),
        groupChanges.stream().map(Change::of).toList());
  }

  /**
   * The changes as they were reported, checked as a mapper's are: one the host cannot record fails
   * the whole record.
   *
   * @throws IllegalArgumentException when a change is of a kind this host does not know, or names a
   *     key or object id the host cannot record
   */
  public List<GroupChange> groupChanges() {
    return changes.stream().map(Change::groupChange).toList();
  }

  /**
   * One change: its kind, the group it changes, and what else that kind names.
   *
   * @param objectId the object joining or leaving the group, for those kinds only
   * @param objectIds the group's whole membership, for a member list only
   * @param orphans {@code "hide"} for a member list hiding what it leaves orphaned; null for one
   *     keeping them, and for every other kind
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record Change(
      String kind, String groupKey, String objectId, List<String> objectIds, String orphans) {

    private static final String JOIN = "join";
    private static final String LEAVE = "leave";
    private static final String MEMBERS = "members";
    private static final String RETIRE = "retire";
    private static final String HIDE = "hide";

    static Change of(GroupChange change) {
      return switch (change) {
        case GroupChange.Join(var objectId, var groupKey) ->
            new Change(JOIN, groupKey, objectId, null, null);
        case GroupChange.Leave(var objectId, var groupKey) ->
            new Change(LEAVE, groupKey, objectId, null, null);
        case GroupChange.Members(var groupKey, var objectIds, var orphans) ->
            new Change(MEMBERS, groupKey, null, List.copyOf(objectIds), word(orphans));
        case GroupChange.Retire(var groupKey) -> new Change(RETIRE, groupKey, null, null, null);
      };
    }

    GroupChange groupChange() {
      return switch (Objects.requireNonNull(kind, "kind")) {
        case JOIN -> GroupChange.join(objectId, groupKey);
        case LEAVE -> GroupChange.leave(objectId, groupKey);
        case MEMBERS ->
            GroupChange.members(
                groupKey,
                new LinkedHashSet<>(Objects.requireNonNull(objectIds, "objectIds")),
                orphansOf(orphans));
        case RETIRE -> GroupChange.retire(groupKey);
        default -> throw new IllegalArgumentException("Unknown Group Change kind: " + kind);
      };
    }

    /**
     * Only a list that hides says so, so a list written before lists could hide reads as keeping.
     */
    private static String word(GroupChange.Orphans orphans) {
      return switch (orphans) {
        case KEEP -> null;
        case HIDE -> HIDE;
      };
    }

    private static GroupChange.Orphans orphansOf(String word) {
      if (word == null) {
        return GroupChange.Orphans.KEEP;
      }
      if (HIDE.equals(word)) {
        return GroupChange.Orphans.HIDE;
      }
      throw new IllegalArgumentException("Unknown member list orphans choice: " + word);
    }
  }
}
