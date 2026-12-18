// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.objectgroup;

import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * One step of what a batch does to memberships, netted in the order its messages came. A batch's
 * steps apply one after the other.
 *
 * @param groupWideChanges what the step does to whole groups, each group once; they apply before
 *     {@code memberships}
 * @param memberships the net joins and leaves per source that follow them
 */
public record MembershipChanges(
    List<GroupWideChange> groupWideChanges, Map<UUID, List<GroupChange>> memberships) {

  public MembershipChanges {
    groupWideChanges = List.copyOf(Objects.requireNonNull(groupWideChanges, "groupWideChanges"));
    var copied = new LinkedHashMap<UUID, List<GroupChange>>();
    Objects.requireNonNull(memberships, "memberships")
        .forEach(
            (source, changes) -> {
              changes.forEach(MembershipChanges::requireMembershipChange);
              copied.put(source, List.copyOf(changes));
            });
    memberships = Collections.unmodifiableMap(copied);
  }

  /**
   * A retirement or a member list changes a whole group, which {@code groupWideChanges} holds, not
   * one membership.
   */
  private static void requireMembershipChange(GroupChange change) {
    if (change instanceof GroupChange.Retire) {
      throw new IllegalArgumentException("A retirement is not a membership change");
    }
    if (change instanceof GroupChange.Members) {
      throw new IllegalArgumentException("A member list is not a membership change");
    }
  }
}
