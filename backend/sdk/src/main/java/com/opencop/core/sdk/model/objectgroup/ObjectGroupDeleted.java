// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

import java.util.Objects;

/**
 * Core deleted one of a source's Object Groups. Core publishes it on the raw topic under the
 * source's key, so the processor ends the group's memberships and forgets it was gone upstream in
 * order with the source's own messages. The source travels in the record's {@code
 * opencop-source-id} header, as for every raw record.
 *
 * @param change what the delete did under Core's lock; null in a record that does not carry it,
 *     which the processor reads as a delete of a group that was there
 */
public record ObjectGroupDeleted(String groupKey, Change change) {

  /** What a delete did. */
  public enum Change {
    /** The group was there and is deleted. */
    DELETED,
    /** No group had the key: nothing was deleted, but memberships left under it end. */
    ALREADY_DELETED
  }

  public ObjectGroupDeleted {
    Objects.requireNonNull(groupKey, "groupKey");
  }
}
