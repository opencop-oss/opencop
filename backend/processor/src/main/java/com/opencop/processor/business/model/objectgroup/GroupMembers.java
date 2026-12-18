// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.objectgroup;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/** The objects recorded in one of a source's Object Groups, in object id order. */
public record GroupMembers(UUID source, String groupKey, List<String> objectIds) {

  public GroupMembers {
    Objects.requireNonNull(source, "source");
    Objects.requireNonNull(groupKey, "groupKey");
    objectIds = List.copyOf(objectIds);
  }
}
