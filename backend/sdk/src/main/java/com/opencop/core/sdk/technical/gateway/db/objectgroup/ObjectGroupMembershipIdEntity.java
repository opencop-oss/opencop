// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.objectgroup;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;

@Embeddable
public class ObjectGroupMembershipIdEntity implements Serializable {

  @Column(name = "source", nullable = false)
  private UUID source;

  @Column(name = "group_key", nullable = false)
  private String groupKey;

  @Column(name = "object_id", nullable = false)
  private String objectId;

  protected ObjectGroupMembershipIdEntity() {}

  @Override
  public boolean equals(Object o) {
    if (this == o) return true;
    if (!(o instanceof ObjectGroupMembershipIdEntity that)) return false;
    return Objects.equals(source, that.source)
        && Objects.equals(groupKey, that.groupKey)
        && Objects.equals(objectId, that.objectId);
  }

  @Override
  public int hashCode() {
    return Objects.hash(source, groupKey, objectId);
  }
}
