// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

import java.util.Objects;
import java.util.UUID;

/**
 * A named group of objects within one source, shown and hidden together on the map.
 *
 * @param id the group's own identity, given when it is created and never reused: a group deleted
 *     and created again with the same key has a new one. Calls address a group by its key.
 * @param key the upstream identifier, unique only within the source
 * @param name the display name the integration gave it
 * @param locked whether only the integration that created it may rename or delete it
 */
public record ObjectGroup(
    UUID id, String key, String name, ObjectGroupState state, boolean locked) {

  public ObjectGroup {
    Objects.requireNonNull(id, "id");
    Objects.requireNonNull(key, "key");
    Objects.requireNonNull(name, "name");
    Objects.requireNonNull(state, "state");
  }
}
