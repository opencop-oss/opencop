// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.objectgroup;

/**
 * What happened to the row of a source's Object Group under one key within a step, as the host's
 * records tell. The store does not write group rows, so these are told rather than seen: the row
 * read after the step decides which of them held. A step keeps both whether a group was created
 * under the key and whether one was deleted, whatever their order.
 *
 * @param created whether a new group was made under the key, which browsers are told of if it
 *     stands
 * @param deleted whether the group under the key was deleted, which browsers drop if no group
 *     stands under the key since
 * @param renamed whether the group was renamed, which browsers are told of as the group stands
 */
public record GroupRowChanges(boolean created, boolean deleted, boolean renamed) {

  /** Nothing happened to the group's row. */
  public static final GroupRowChanges NONE = new GroupRowChanges(false, false, false);

  public GroupRowChanges withCreated() {
    return new GroupRowChanges(true, deleted, renamed);
  }

  public GroupRowChanges withDeleted() {
    return new GroupRowChanges(created, true, renamed);
  }

  public GroupRowChanges withRenamed() {
    return new GroupRowChanges(created, deleted, true);
  }

  /** Whether anything happened to the group's row. */
  public boolean any() {
    return created || deleted || renamed;
  }
}
