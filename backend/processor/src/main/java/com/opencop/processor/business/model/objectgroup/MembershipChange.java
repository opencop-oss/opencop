// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.objectgroup;

import java.util.Objects;
import java.util.UUID;

/**
 * One Membership a step started or ended, as the membership store applied it.
 *
 * @param joined whether the object became a member of the group, rather than stopped being one
 */
public record MembershipChange(UUID source, String groupKey, String objectId, boolean joined) {

  public MembershipChange {
    Objects.requireNonNull(source, "source");
    Objects.requireNonNull(groupKey, "groupKey");
    Objects.requireNonNull(objectId, "objectId");
  }
}
