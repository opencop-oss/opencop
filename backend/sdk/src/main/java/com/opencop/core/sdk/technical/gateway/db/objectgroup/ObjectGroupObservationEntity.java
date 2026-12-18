// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.objectgroup;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.Immutable;

/**
 * A group of a source the data plane saw gone upstream, by group key; such a group is RETIRED.
 * Read-only: the processor records observations with set-based statements.
 */
@Entity
@Immutable
@Table(name = "object_group_observation", schema = "geo")
public class ObjectGroupObservationEntity {

  @EmbeddedId private ObjectGroupObservationIdEntity id;

  @Column(name = "gone_upstream_at", nullable = false)
  private Instant goneUpstreamAt;

  protected ObjectGroupObservationEntity() {}
}
