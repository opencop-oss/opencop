// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import java.util.List;
import java.util.Objects;

/**
 * One change to a source's Object Groups or Memberships, as it took effect. A source's operations
 * apply in order, so each reads against the state the ones before it left.
 *
 * <p>Each names its kind in {@code op} by a stable word rather than a Java name, since
 * announcements cross between services that may run different versions.
 */
@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, include = JsonTypeInfo.As.PROPERTY, property = "op")
@JsonSubTypes({
  @JsonSubTypes.Type(value = ObjectGroupOperation.Group.class, name = "group"),
  @JsonSubTypes.Type(value = ObjectGroupOperation.GroupRemoved.class, name = "group-removed"),
  @JsonSubTypes.Type(value = ObjectGroupOperation.Members.class, name = "members"),
  @JsonSubTypes.Type(value = ObjectGroupOperation.Emptied.class, name = "emptied"),
  @JsonSubTypes.Type(value = ObjectGroupOperation.Joined.class, name = "joined"),
  @JsonSubTypes.Type(value = ObjectGroupOperation.Left.class, name = "left")
})
public sealed interface ObjectGroupOperation {

  /**
   * The group as it now stands, replacing what was known of it under its key. The Memberships under
   * the key stay as they are.
   */
  record Group(ObjectGroup group) implements ObjectGroupOperation {

    public Group {
      Objects.requireNonNull(group, "group");
    }
  }

  /** The group was deleted, with its Memberships. A group made later under its key is another. */
  record GroupRemoved(String groupKey) implements ObjectGroupOperation {

    public GroupRemoved {
      Objects.requireNonNull(groupKey, "groupKey");
    }
  }

  /**
   * The group's Memberships, replacing those held under its key, as when the group is created after
   * Memberships of its key were recorded.
   */
  record Members(String groupKey, List<String> objectIds) implements ObjectGroupOperation {

    public Members {
      Objects.requireNonNull(groupKey, "groupKey");
      objectIds = List.copyOf(objectIds);
    }
  }

  /** Every Membership of the group ended at once. */
  record Emptied(String groupKey) implements ObjectGroupOperation {

    public Emptied {
      Objects.requireNonNull(groupKey, "groupKey");
    }
  }

  /** The object became a member of the group. */
  record Joined(String objectId, String groupKey) implements ObjectGroupOperation {

    public Joined {
      Objects.requireNonNull(objectId, "objectId");
      Objects.requireNonNull(groupKey, "groupKey");
    }
  }

  /** The object stopped being a member of the group. */
  record Left(String objectId, String groupKey) implements ObjectGroupOperation {

    public Left {
      Objects.requireNonNull(objectId, "objectId");
      Objects.requireNonNull(groupKey, "groupKey");
    }
  }
}
