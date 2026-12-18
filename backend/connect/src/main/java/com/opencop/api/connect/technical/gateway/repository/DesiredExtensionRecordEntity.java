// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.repository;

import com.opencop.api.connect.business.connector.ExtensionRecord;
import com.opencop.core.sdk.business.model.integration.connection.extension.ConnectionRecord;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.hibernate.annotations.Immutable;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** Read-only view of a record an integration's extension keeps on a source in Core. */
@Entity
@Immutable
@Table(name = "connection_integration_records", schema = "profiles")
@IdClass(DesiredExtensionRecordEntity.Key.class)
public class DesiredExtensionRecordEntity {

  /** Identifies a record within all sources. */
  public record Key(UUID sourceId, String extensionId, String collection, String recordKey)
      implements Serializable {}

  @Id
  @Column(name = "source_id")
  private UUID sourceId;

  @Id
  @Column(name = "extension_id")
  private String extensionId;

  @Id private String collection;

  @Id
  @Column(name = "record_key")
  private String recordKey;

  @JdbcTypeCode(SqlTypes.JSON)
  @Column(nullable = false, columnDefinition = "jsonb")
  private Map<String, Object> document;

  @Column(nullable = false)
  private long revision;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "created_by")
  private UUID createdBy;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Column(name = "updated_by")
  private UUID updatedBy;

  protected DesiredExtensionRecordEntity() {}

  UUID sourceId() {
    return sourceId;
  }

  ExtensionRecord toExtensionRecord() {
    return new ExtensionRecord(
        extensionId,
        new ConnectionRecord(
            collection, recordKey, document, revision, createdAt, createdBy, updatedAt, updatedBy));
  }
}
