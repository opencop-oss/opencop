// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.objectgroup;

import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

/**
 * An object's Membership of a group of its source, by group key. Read-only: the processor records
 * Memberships with set-based statements.
 */
@Entity
@Immutable
@Table(name = "object_group_membership", schema = "geo")
public class ObjectGroupMembershipEntity {

  @EmbeddedId private ObjectGroupMembershipIdEntity id;

  protected ObjectGroupMembershipEntity() {}
}
