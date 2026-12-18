// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.objectgroup;

import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import java.util.Objects;
import java.util.UUID;

/**
 * An Object Group the host holds and has not deleted, as its committed row stands.
 *
 * @param state whether the group is recorded gone upstream, once the batch committed
 */
public record HeldObjectGroup(
    UUID source, UUID id, String key, String name, boolean locked, ObjectGroupState state) {

  public HeldObjectGroup {
    Objects.requireNonNull(source, "source");
    Objects.requireNonNull(id, "id");
    Objects.requireNonNull(key, "key");
    Objects.requireNonNull(name, "name");
    Objects.requireNonNull(state, "state");
  }

  /** The group in the given state. */
  public ObjectGroup in(ObjectGroupState state) {
    return new ObjectGroup(id, key, name, state, locked);
  }

  /** The group as it stands once the batch committed. */
  public ObjectGroup asItStands() {
    return in(state);
  }
}
