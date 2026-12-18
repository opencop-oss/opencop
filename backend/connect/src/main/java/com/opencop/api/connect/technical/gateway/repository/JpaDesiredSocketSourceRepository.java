// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.repository;

import com.opencop.api.connect.business.connector.DesiredSocketSource;
import com.opencop.api.connect.business.connector.ExtensionRecord;
import com.opencop.api.connect.ports.gateway.repository.DesiredSocketSourceRepository;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.settings.SettingsOverrides;
import com.opencop.core.sdk.business.registry.integration.connection.behavior.ConnectionBehaviorRegistry;
import com.opencop.core.sdk.model.connection.add.TransportKind;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.datasource.AccessMode;
import com.opencop.core.sdk.model.datasource.SocketDataSource;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/**
 * Reads the socket connections Connect should run. A connection whose stored setup cannot be read
 * is left out, with a warning naming it once, so one corrupt row cannot stop the others from
 * starting, stopping or changing.
 */
@Repository
@Transactional(readOnly = true)
public class JpaDesiredSocketSourceRepository implements DesiredSocketSourceRepository {

  private static final Logger log = LoggerFactory.getLogger(JpaDesiredSocketSourceRepository.class);

  private static final List<TransportKind> SOCKET_PROVIDERS =
      List.of(TransportKind.TCP, TransportKind.UDP, TransportKind.RTSP);

  private final DesiredSocketSourceJpaRepository jpa;
  private final DesiredExtensionRecordJpaRepository records;
  private final Set<String> extensionsReadByActions;
  private final ObjectMapper objectMapper;
  private final Set<UUID> reportedUnreadable = ConcurrentHashMap.newKeySet();

  /**
   * @param behaviors names the extensions whose records on-connect actions read: the only records
   *     read with the sources, so an extension keeping many records no action reads costs nothing
   */
  public JpaDesiredSocketSourceRepository(
      DesiredSocketSourceJpaRepository jpa,
      DesiredExtensionRecordJpaRepository records,
      ConnectionBehaviorRegistry behaviors,
      ObjectMapper objectMapper) {
    this.jpa = jpa;
    this.records = records;
    this.extensionsReadByActions = behaviors.extensionsReadByActions();
    this.objectMapper = objectMapper;
  }

  @Override
  public String diagnosticLabel() {
    return "Postgres desired-state repository";
  }

  @Override
  public Optional<DesiredSocketSource> findSocketSourceById(UUID sourceId) {
    return jpa.findByIdAndProviderInAndArchivedAtIsNull(sourceId, SOCKET_PROVIDERS)
        .flatMap(entity -> desired(List.of(entity)).stream().findFirst());
  }

  @Override
  public List<DesiredSocketSource> findEnabledSocketSourcesAssignedTo(String instanceId) {
    return desired(
        jpa
            .findByEnabledTrueAndAssignedInstanceAndProviderInAndArchivedAtIsNullOrderByCreatedAtDesc(
                instanceId, SOCKET_PROVIDERS));
  }

  @Override
  public Map<UUID, SocketDataSource> findSocketSourcesByIds(Set<UUID> sourceIds) {
    if (sourceIds == null || sourceIds.isEmpty()) {
      return Collections.emptyMap();
    }

    return jpa.findByIdInAndProviderInAndArchivedAtIsNull(sourceIds, SOCKET_PROVIDERS).stream()
        .flatMap(entity -> toSocketSource(entity).stream())
        .collect(Collectors.toMap(SocketDataSource::id, Function.identity()));
  }

  /**
   * The sources with their settings and the records their actions read, those in one query for all
   * of them. A connection without a settings row overrides nothing, and one without records gives
   * its actions nothing to work from.
   */
  private List<DesiredSocketSource> desired(List<DesiredSocketSourceEntity> entities) {
    var recordsBySource = recordsOf(entities);
    return entities.stream()
        .flatMap(
            entity ->
                toSocketSource(entity).stream()
                    .map(
                        source ->
                            new DesiredSocketSource(
                                source,
                                Optional.ofNullable(entity.getIntegrationSettings())
                                    .map(SettingsOverrides::new),
                                recordsBySource.getOrDefault(entity.getId(), List.of()))))
        .toList();
  }

  private Map<UUID, List<ExtensionRecord>> recordsOf(List<DesiredSocketSourceEntity> entities) {
    if (entities.isEmpty() || extensionsReadByActions.isEmpty()) {
      return Map.of();
    }
    return records
        .findBySourceIdInAndExtensionIdInOrderBySourceIdAscExtensionIdAscCollectionAscRecordKeyAsc(
            entities.stream().map(DesiredSocketSourceEntity::getId).toList(),
            extensionsReadByActions)
        .stream()
        .collect(
            Collectors.groupingBy(
                DesiredExtensionRecordEntity::sourceId,
                Collectors.mapping(
                    DesiredExtensionRecordEntity::toExtensionRecord, Collectors.toList())));
  }

  private Optional<SocketDataSource> toSocketSource(DesiredSocketSourceEntity entity) {
    var spec = readableSpec(entity);
    if (spec.isEmpty()) {
      return Optional.empty();
    }
    return Optional.of(socketSource(entity, spec.get()));
  }

  private SocketDataSource socketSource(DesiredSocketSourceEntity entity, ConnectionSpec spec) {
    return new SocketDataSource(
        entity.getId(),
        entity.getName(),
        entity.getTenant(),
        spec,
        entity.getIngressMapperId(),
        entity.getEgressMapperId(),
        integrationReference(entity),
        AccessMode.fromString(entity.getAccess()),
        entity.isEnabled(),
        entity.getAssignedInstance(),
        null, // archivedAt - not projected
        null, // archivedBy - not projected
        entity.getCreatedAt(),
        null, // createdBy - not projected
        entity.getUpdatedAt(),
        null, // updatedBy - not projected
        null, // lastEventAt - not projected
        entity.isDefaultVisible());
  }

  private static IntegrationConnectionSchemaReference integrationReference(
      DesiredSocketSourceEntity entity) {
    if (entity.getIntegrationId() == null) {
      return null;
    }
    return new IntegrationConnectionSchemaReference(
        entity.getIntegrationId(), entity.getConnectionSchemaVersion());
  }

  /** The connection's stored setup, or none when it is not a setup that can be read. */
  private Optional<ConnectionSpec> readableSpec(DesiredSocketSourceEntity entity) {
    try {
      var spec = objectMapper.readValue(entity.getConnectionSpec(), ConnectionSpec.class);
      if (spec != null) {
        return Optional.of(spec);
      }
      reportUnreadable(entity.getId(), null);
    } catch (RuntimeException e) {
      reportUnreadable(entity.getId(), e);
    }
    return Optional.empty();
  }

  private void reportUnreadable(UUID sourceId, RuntimeException cause) {
    if (reportedUnreadable.add(sourceId)) {
      log.warn(
          "Leaving out connection {}: its stored setup cannot be read; delete it and create it"
              + " again",
          sourceId,
          cause);
    }
  }
}
