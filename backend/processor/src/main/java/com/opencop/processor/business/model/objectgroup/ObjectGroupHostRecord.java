// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.objectgroup;

import java.util.Objects;
import java.util.UUID;

/** The host's record of what it did to one of a source's Object Groups. */
public record ObjectGroupHostRecord(UUID source, String groupKey, Kind kind)
    implements ObjectGroupMessage {

  public enum Kind {
    /** The host deleted the group. */
    DELETED,
    /** The host made a retired group active again. */
    REACTIVATED,
    /** The host made a new group under the key. */
    CREATED,
    /** The host found the group already there. */
    REPEATED,
    /** The host found no group to delete. */
    ALREADY_DELETED,
    /** The host gave the group a new name. */
    RENAMED;

    /**
     * Every create, whatever it did, means the group is there upstream: it is no longer recorded
     * gone, so joins from then on are recorded. Memberships its retirement ended stay ended.
     */
    public boolean isCreate() {
      return this == CREATED || this == REACTIVATED || this == REPEATED;
    }
  }

  public ObjectGroupHostRecord {
    Objects.requireNonNull(source, "source");
    Objects.requireNonNull(groupKey, "groupKey");
    Objects.requireNonNull(kind, "kind");
  }
}
