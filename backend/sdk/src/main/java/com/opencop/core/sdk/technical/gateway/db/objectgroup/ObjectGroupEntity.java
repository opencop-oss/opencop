// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.objectgroup;

import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** A source's Object Group. Core writes it; the websocket reads it for snapshots. */
@Entity
@Table(name = "object_group", schema = "geo")
public class ObjectGroupEntity {

  /** The group's own id. A key can name several rows over time, deleted ones included. */
  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "source", nullable = false, updatable = false)
  private UUID source;

  @Column(name = "group_key", nullable = false, updatable = false)
  private String groupKey;

  @Column(nullable = false)
  private String name;

  @Column(nullable = false, updatable = false)
  private boolean locked;

  @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "created_by", updatable = false)
  private UUID createdBy;

  @Column(name = "updated_at", nullable = false, insertable = false, updatable = false)
  private Instant updatedAt;

  @Column(name = "updated_by")
  private UUID updatedBy;

  /** Set when the group is deleted; a deleted group is only a record, and no live read sees it. */
  @Column(name = "deleted_at", insertable = false)
  private Instant deletedAt;

  @Column(name = "deleted_by", insertable = false)
  private UUID deletedBy;

  protected ObjectGroupEntity() {}

  public ObjectGroupEntity(
      UUID source, String groupKey, String name, boolean locked, UUID createdBy) {
    this.source = source;
    this.groupKey = groupKey;
    this.name = name;
    this.locked = locked;
    this.createdBy = createdBy;
    this.updatedBy = createdBy;
  }

  public void rename(String name, UUID updatedBy) {
    this.name = name;
    this.updatedBy = updatedBy;
  }

  public UUID source() {
    return source;
  }

  public String groupKey() {
    return groupKey;
  }

  public ObjectGroup toObjectGroup(boolean goneUpstream) {
    return new ObjectGroup(id, groupKey, name, ObjectGroupState.of(goneUpstream), locked);
  }
}
