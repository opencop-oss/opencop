// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.db.objectgroup;

import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupGateway;
import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.technical.gateway.db.objectgroup.ObjectGroupEntity;
import jakarta.persistence.EntityManager;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Repository;

@Repository
public class JpaObjectGroupGateway implements ObjectGroupGateway {

  private final ObjectGroupJpaRepository repository;
  private final EntityManager entityManager;

  JpaObjectGroupGateway(ObjectGroupJpaRepository repository, EntityManager entityManager) {
    this.repository = repository;
    this.entityManager = entityManager;
  }

  @Override
  public Optional<ObjectGroup> find(UUID sourceId, String key) {
    return repository
        .findBySourceAndGroupKeyAndDeletedAtIsNull(sourceId, key)
        .map(entity -> export(entity, goneUpstream(List.of(sourceId))));
  }

  @Override
  public List<ObjectGroup> list(UUID sourceId) {
    var gone = goneUpstream(List.of(sourceId));
    return repository.findBySourceAndDeletedAtIsNullOrderByGroupKey(sourceId).stream()
        .map(entity -> export(entity, gone))
        .toList();
  }

  @Override
  public Map<UUID, List<ObjectGroup>> listAll(Collection<UUID> sourceIds) {
    if (sourceIds.isEmpty()) {
      return Map.of();
    }
    var gone = goneUpstream(sourceIds);
    return repository.findBySourceInAndDeletedAtIsNullOrderByGroupKey(sourceIds).stream()
        .collect(
            Collectors.groupingBy(
                ObjectGroupEntity::source,
                LinkedHashMap::new,
                Collectors.mapping(entity -> export(entity, gone), Collectors.toList())));
  }

  @Override
  public long count(UUID sourceId) {
    return repository.countBySourceAndDeletedAtIsNull(sourceId);
  }

  @Override
  public boolean existsFor(UUID sourceId) {
    return repository.existsBySourceAndDeletedAtIsNull(sourceId);
  }

  @Override
  public ObjectGroup create(UUID sourceId, String key, String name, boolean locked, UUID userId) {
    var entity = new ObjectGroupEntity(sourceId, key, name, locked, userId);
    entityManager.persist(entity);
    return written(entity);
  }

  @Override
  public ObjectGroup rename(UUID sourceId, String key, String name, UUID userId) {
    var entity = live(sourceId, key);
    entity.rename(name, userId);
    return written(entity);
  }

  @Override
  public ObjectGroup reactivate(UUID sourceId, String key, UUID userId) {
    repository.touch(sourceId, key, userId);
    return written(live(sourceId, key));
  }

  @Override
  public void delete(UUID sourceId, String key, UUID userId) {
    repository.markDeleted(sourceId, key, userId);
  }

  @Override
  public void deleteMemberships(UUID sourceId) {
    repository.deleteMembershipsBySource(sourceId);
  }

  @Override
  public void deleteObservations(UUID sourceId) {
    repository.deleteObservationsBySource(sourceId);
  }

  /** The timestamps are the database's: the row is re-read once it is written. */
  private ObjectGroup written(ObjectGroupEntity entity) {
    entityManager.flush();
    entityManager.refresh(entity);
    return export(entity, goneUpstream(List.of(entity.source())));
  }

  private ObjectGroupEntity live(UUID sourceId, String key) {
    return repository.findBySourceAndGroupKeyAndDeletedAtIsNull(sourceId, key).orElseThrow();
  }

  private Set<SourceGroupKey> goneUpstream(Collection<UUID> sourceIds) {
    return repository.findGoneUpstream(sourceIds).stream()
        .map(gone -> new SourceGroupKey(gone.getSource(), gone.getGroupKey()))
        .collect(Collectors.toSet());
  }

  /**
   * open-in-view keeps one EntityManager for the whole request, across the use case's transactions.
   * A row left managed would answer the request's later lookups with the state it was loaded with.
   */
  private ObjectGroup export(ObjectGroupEntity entity, Set<SourceGroupKey> gone) {
    entityManager.detach(entity);
    return entity.toObjectGroup(
        gone.contains(new SourceGroupKey(entity.source(), entity.groupKey())));
  }

  /** A group's key within its source, as the data plane records it gone upstream. */
  private record SourceGroupKey(UUID source, String groupKey) {}
}
