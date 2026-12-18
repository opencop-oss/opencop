// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.mapping.ingress;

import com.opencop.core.sdk.model.objectgroup.ObjectGroupText;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskRequest;
import java.util.List;
import java.util.Objects;

/**
 * What an ingress mapper reports beside the objects it maps: the source's {@link GroupChange}s, in
 * the order they happened, the {@link ConnectionTaskRequest connection tasks} it asks for, the
 * {@link UrlAttachment URLs} to attach to its objects, and the objects to take off the map should
 * the record leave them in no Object Group.
 *
 * @param hideIfOrphaned the objects of the source the message came from to take off the live map
 *     if, once the host has recorded the record's batch, they are orphaned: in no Object Group of
 *     the source, a membership recorded before its group exists counting as one. Each is checked as
 *     a Group Change's object id is. See {@link DecodedMappingResult#withHideIfOrphaned}.
 */
public record MappingReports(
    List<GroupChange> groupChanges,
    List<ConnectionTaskRequest> tasks,
    List<UrlAttachment> attachments,
    List<String> hideIfOrphaned) {

  /** A mapper that reports nothing. */
  public static final MappingReports NONE =
      new MappingReports(List.of(), List.of(), List.of(), List.of());

  public MappingReports {
    groupChanges = List.copyOf(Objects.requireNonNull(groupChanges, "groupChanges"));
    tasks = List.copyOf(Objects.requireNonNull(tasks, "tasks"));
    attachments = List.copyOf(Objects.requireNonNull(attachments, "attachments"));
    hideIfOrphaned = List.copyOf(Objects.requireNonNull(hideIfOrphaned, "hideIfOrphaned"));
    hideIfOrphaned.forEach(objectId -> ObjectGroupText.requireKey(objectId, "objectId"));
  }

  public boolean isEmpty() {
    return groupChanges.isEmpty()
        && tasks.isEmpty()
        && attachments.isEmpty()
        && hideIfOrphaned.isEmpty();
  }
}
