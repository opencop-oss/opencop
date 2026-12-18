// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.objectgroup;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;

@Embeddable
public class ObjectGroupObservationIdEntity implements Serializable {

  @Column(name = "source", nullable = false)
  private UUID source;

  @Column(name = "group_key", nullable = false)
  private String groupKey;

  protected ObjectGroupObservationIdEntity() {}

  @Override
  public boolean equals(Object o) {
    if (this == o) return true;
    if (!(o instanceof ObjectGroupObservationIdEntity that)) return false;
    return Objects.equals(source, that.source) && Objects.equals(groupKey, that.groupKey);
  }

  @Override
  public int hashCode() {
    return Objects.hash(source, groupKey);
  }
}
