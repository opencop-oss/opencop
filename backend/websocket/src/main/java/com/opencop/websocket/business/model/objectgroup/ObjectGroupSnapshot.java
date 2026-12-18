// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.business.model.objectgroup;

import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import java.util.List;

/**
 * A source's Object Groups and their Memberships as of one Object Group Revision. It holds only the
 * groups Core holds and has not deleted, and only their Memberships.
 *
 * @param revision the source's Object Group Revision the snapshot reflects; 0 before any change
 * @param groups the groups, in key order
 * @param memberships each group's members, in key order; a group without members is absent
 */
public record ObjectGroupSnapshot(
    long revision, List<ObjectGroup> groups, List<ObjectGroupMembers> memberships) {

  public ObjectGroupSnapshot {
    groups = List.copyOf(groups);
    memberships = List.copyOf(memberships);
  }
}
