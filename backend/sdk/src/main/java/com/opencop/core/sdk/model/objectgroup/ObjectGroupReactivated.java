// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

import java.util.Objects;

/**
 * Core created one of a source's Object Groups, again or anew. Core publishes it with every create,
 * whatever the group's state, on the raw topic under the source's key, so the processor stops
 * recording the group gone in order with the source's own messages: a retirement still in flight
 * before it cannot leave the group retired. The source travels in the record's {@code
 * opencop-source-id} header, as for every raw record.
 *
 * @param change what the create did to the group under Core's lock; null in a record that does not
 *     carry it, which the processor reads as a create of a new group
 */
public record ObjectGroupReactivated(String groupKey, Change change) {

  /** What a create did to the group. */
  public enum Change {
    /** No group had the key: a new one was made. */
    CREATED,
    /** The group was retired and is active again, with the same id. */
    REACTIVATED,
    /** The group was already there: nothing changed. */
    REPEATED
  }

  public ObjectGroupReactivated {
    Objects.requireNonNull(groupKey, "groupKey");
  }
}
