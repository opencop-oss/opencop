// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.db.objectgroup;

import com.opencop.core.sdk.technical.gateway.db.objectgroup.ObjectGroupEntity;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * The sources' Object Groups. Every read but by id is of the groups not deleted: a deleted group is
 * kept only as a record.
 */
public interface ObjectGroupJpaRepository extends JpaRepository<ObjectGroupEntity, UUID> {

  Optional<ObjectGroupEntity> findBySourceAndGroupKeyAndDeletedAtIsNull(
      UUID source, String groupKey);

  List<ObjectGroupEntity> findBySourceAndDeletedAtIsNullOrderByGroupKey(UUID source);

  List<ObjectGroupEntity> findBySourceInAndDeletedAtIsNullOrderByGroupKey(Collection<UUID> sources);

  long countBySourceAndDeletedAtIsNull(UUID source);

  boolean existsBySourceAndDeletedAtIsNull(UUID source);

  /** The groups of the sources the data plane recorded gone upstream. */
  @Query(
      value =
          "SELECT source, group_key AS groupKey FROM geo.object_group_observation"
              + " WHERE source IN (:sources)",
      nativeQuery = true)
  List<ObservedGone> findGoneUpstream(@Param("sources") Collection<UUID> sources);

  /** Records who last changed the group; the row's trigger records when, even for the same user. */
  @Modifying
  @Query(
      "UPDATE ObjectGroupEntity objectGroup SET objectGroup.updatedBy = :updatedBy"
          + " WHERE objectGroup.source = :source AND objectGroup.groupKey = :key"
          + " AND objectGroup.deletedAt IS NULL")
  void touch(
      @Param("source") UUID source, @Param("key") String key, @Param("updatedBy") UUID updatedBy);

  /**
   * Marks the group not deleted under this key deleted, keeping its row and who last changed it
   * before. The time is the database's, as for the row's other times.
   *
   * <p>JPA derived query method won't work here: Spring Data derives no updates, and setting the
   * fields on a loaded entity would stamp the application's clock instead of the database's.
   */
  @Modifying
  @Query(
      "UPDATE ObjectGroupEntity objectGroup"
          + " SET objectGroup.deletedAt = instant, objectGroup.deletedBy = :deletedBy"
          + " WHERE objectGroup.source = :source AND objectGroup.groupKey = :key"
          + " AND objectGroup.deletedAt IS NULL")
  void markDeleted(
      @Param("source") UUID source, @Param("key") String key, @Param("deletedBy") UUID deletedBy);

  @Modifying
  @Query(
      value = "DELETE FROM geo.object_group_membership WHERE source = :source",
      nativeQuery = true)
  void deleteMembershipsBySource(@Param("source") UUID source);

  @Modifying
  @Query(
      value = "DELETE FROM geo.object_group_observation WHERE source = :source",
      nativeQuery = true)
  void deleteObservationsBySource(@Param("source") UUID source);

  /** A group the data plane recorded gone upstream. */
  interface ObservedGone {
    UUID getSource();

    String getGroupKey();
  }
}
