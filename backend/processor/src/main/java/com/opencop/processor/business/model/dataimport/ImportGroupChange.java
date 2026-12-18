// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.dataimport;

import com.opencop.core.sdk.model.objectgroup.ObjectGroupText;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.processor.business.model.objectgroup.ReportedGroupChanges;
import java.util.Collection;
import java.util.Objects;
import java.util.UUID;

/**
 * Every object one of a source's imports holds joins, or leaves, a group, as the source's
 * integration asked. It applies to the objects the import holds where the change stands in its
 * batch, and nothing is kept for objects the import produces later.
 *
 * @param integrationId the integration that asked, which the source must still be bound to
 */
public record ImportGroupChange(
    UUID source, UUID integrationId, UUID importId, String groupKey, Kind kind) {

  /** Whether the import's objects join the group or leave it. */
  public enum Kind {
    JOIN,
    LEAVE
  }

  /**
   * @throws IllegalArgumentException when the host cannot record the group key, as for a Group
   *     Change, which fails the record that asked for it only
   */
  public ImportGroupChange {
    Objects.requireNonNull(source, "source");
    Objects.requireNonNull(integrationId, "integrationId");
    Objects.requireNonNull(importId, "importId");
    Objects.requireNonNull(kind, "kind");
    ObjectGroupText.requireKey(groupKey, "groupKey");
  }

  /**
   * The change as the integration's own Group Changes, one per object, in their order, admitted as
   * they are. An object whose id no membership can hold is left out, rather than failing the batch
   * that records the rest.
   */
  public ReportedGroupChanges reported(Collection<String> objectIds) {
    var changes =
        objectIds.stream().filter(ImportGroupChange::canBeMember).map(this::change).toList();
    return new ReportedGroupChanges(source, integrationId, changes);
  }

  private GroupChange change(String objectId) {
    return switch (kind) {
      case JOIN -> GroupChange.join(objectId, groupKey);
      case LEAVE -> GroupChange.leave(objectId, groupKey);
    };
  }

  /** Whether a membership can hold the object's id, as the host stores it. */
  private static boolean canBeMember(String objectId) {
    return ObjectGroupText.keyViolation(objectId).isEmpty();
  }
}
