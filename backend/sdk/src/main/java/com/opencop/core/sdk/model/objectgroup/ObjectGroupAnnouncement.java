// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * What one committed transaction changed in a source's Object Groups and Memberships, published
 * after the commit on the {@code OBJECT_GROUP_CHANGES} cache channel. Every transaction that
 * changed the source is announced, so a source's announced revisions follow each other: one that
 * does not follow the last tells that an announcement was lost.
 *
 * @param revision the source's Object Group Revision the transaction produced
 * @param operations the changes a browser applies, in the order they took effect; none for a change
 *     no browser sees
 */
public record ObjectGroupAnnouncement(
    UUID sourceId, long revision, List<ObjectGroupOperation> operations) {

  public ObjectGroupAnnouncement {
    Objects.requireNonNull(sourceId, "sourceId");
    operations = List.copyOf(Objects.requireNonNull(operations, "operations"));
  }
}
