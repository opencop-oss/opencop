// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.objectgroup;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;
import org.hibernate.annotations.Immutable;

/**
 * A source's Object Group Revision; a source without one is at revision 0. Read-only: the processor
 * raises it in the transaction that changes the source's groups.
 */
@Entity
@Immutable
@Table(name = "object_group_revision", schema = "geo")
public class ObjectGroupRevisionEntity {

  @Id
  @Column(name = "source", nullable = false)
  private UUID source;

  @Column(name = "revision", nullable = false)
  private long revision;

  protected ObjectGroupRevisionEntity() {}
}
