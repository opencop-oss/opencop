// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.gateway.objectgroup;

import com.opencop.core.sdk.technical.gateway.db.objectgroup.ObjectGroupEntity;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

/** The reads that make up a source's Object Group Snapshot, in its reader's transaction. */
public interface ObjectGroupSnapshotJpaRepository extends Repository<ObjectGroupEntity, UUID> {

  /** The source's revision; a source never changed has none. */
  @Query(
      "SELECT revision.revision FROM ObjectGroupRevisionEntity revision"
          + " WHERE revision.source = :source")
  Optional<Long> findRevision(@Param("source") UUID source);

  /** The source's groups not deleted, in key order, each with whether it is gone upstream. */
  @Query(
      """
      SELECT liveGroup,
             CASE WHEN observation.goneUpstreamAt IS NULL THEN false ELSE true END
      FROM ObjectGroupEntity liveGroup
      LEFT JOIN ObjectGroupObservationEntity observation
        ON observation.id.source = liveGroup.source
       AND observation.id.groupKey = liveGroup.groupKey
      WHERE liveGroup.source = :source AND liveGroup.deletedAt IS NULL
      ORDER BY liveGroup.groupKey
      """)
  List<SnapshotGroup> findLiveGroups(@Param("source") UUID source);

  /**
   * The Memberships of the source's groups not deleted, by key and then object id. Those of a key
   * no group holds are left out.
   */
  @Query(
      """
      SELECT membership.id.groupKey, membership.id.objectId
      FROM ObjectGroupMembershipEntity membership
      JOIN ObjectGroupEntity liveGroup
        ON liveGroup.source = membership.id.source
       AND liveGroup.groupKey = membership.id.groupKey
      WHERE membership.id.source = :source AND liveGroup.deletedAt IS NULL
      ORDER BY membership.id.groupKey, membership.id.objectId
      """)
  List<SnapshotMembership> findLiveMemberships(@Param("source") UUID source);

  record SnapshotGroup(ObjectGroupEntity objectGroup, boolean goneUpstream) {}

  record SnapshotMembership(String groupKey, String objectId) {}
}
