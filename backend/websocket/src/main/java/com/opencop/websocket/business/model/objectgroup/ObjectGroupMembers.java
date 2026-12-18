// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.business.model.objectgroup;

import java.util.List;

/** The objects that belong to one Object Group of a source. */
public record ObjectGroupMembers(String groupKey, List<String> objectIds) {

  public ObjectGroupMembers {
    objectIds = List.copyOf(objectIds);
  }
}
