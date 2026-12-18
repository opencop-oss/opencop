// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.configuration;

import com.opencop.core.api.general.business.model.Caller;
import com.opencop.core.api.general.business.model.audit.AuditEntry.EntityType;
import com.opencop.core.api.general.business.model.audit.AuditEntry.Operation;
import com.opencop.core.api.general.business.model.audit.AuditEvent;
import com.opencop.core.api.general.business.model.connection.ConnectionMetadata;
import com.opencop.core.api.general.business.model.connection.access.ConnectionAccess;
import com.opencop.core.api.general.business.model.connection.configuration.ConnectionConfigurationChange;
import com.opencop.core.api.general.business.policy.ResourceLifecyclePolicy;
import com.opencop.core.api.general.business.policy.connection.access.AccessModeFormatPolicy;
import com.opencop.core.api.general.business.service.ConnectInstanceFailover;
import com.opencop.core.api.general.business.usecase.connection.DataSourceAuditProjection;
import com.opencop.core.api.general.ports.gateway.audit.AuditRecorder;
import com.opencop.core.api.general.ports.gateway.authorization.ConnectionAuthorization;
import com.opencop.core.api.general.ports.gateway.connection.ConnectionMetadataGateway;
import com.opencop.core.api.general.ports.gateway.repository.DataSourceRepository;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionExceptionCodes;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionManagementException;
import com.opencop.core.api.general.ports.usecase.connection.configuration.ConfigureConnection;
import com.opencop.core.api.general.ports.usecase.connection.retrieve.RetrieveConnection;
import com.opencop.core.sdk.model.connection.ConnectionInfo;
import com.opencop.core.sdk.model.datasource.AccessMode;
import com.opencop.core.sdk.model.datasource.SocketDataSource;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Changes a connection's access mode with the mappers it reads and writes with, and its integration
 * settings overrides, while it runs.
 *
 * <p>Each part is checked exactly as a creation checks the same selection, and both are checked
 * before either is written, so a rejection stores neither. Once the change commits, Connect is
 * woken to apply it to the running connector in place; nothing restarts it.
 */
@Component
public class ConfigureConnectionUsecase implements ConfigureConnection {

  private static final String OPERATION = "configure";

  private final ConnectionAuthorization authorization;
  private final ConnectionMetadataGateway connections;
  private final DataSourceRepository dataSources;
  private final ConnectionAccessChange accessChange;
  private final ConnectionSettingsChange settingsChange;
  private final ConnectInstanceFailover instanceFailover;
  private final RetrieveConnection retrieveConnection;
  private final AuditRecorder auditRecorder;
  private final DataSourceAuditProjection projection;
  private final TransactionTemplate transactionTemplate;

  public ConfigureConnectionUsecase(
      ConnectionAuthorization authorization,
      ConnectionMetadataGateway connections,
      DataSourceRepository dataSources,
      ConnectionAccessChange accessChange,
      ConnectionSettingsChange settingsChange,
      ConnectInstanceFailover instanceFailover,
      RetrieveConnection retrieveConnection,
      AuditRecorder auditRecorder,
      DataSourceAuditProjection projection,
      TransactionTemplate transactionTemplate) {
    this.authorization = authorization;
    this.connections = connections;
    this.dataSources = dataSources;
    this.accessChange = accessChange;
    this.settingsChange = settingsChange;
    this.instanceFailover = instanceFailover;
    this.retrieveConnection = retrieveConnection;
    this.auditRecorder = auditRecorder;
    this.projection = projection;
    this.transactionTemplate = transactionTemplate;
  }

  @Override
  public ConnectionInfo configure(
      UUID sourceId, ConnectionConfigurationChange change, Caller actor) {
    var userId = actor.userId();
    authorization.assertDirectOwnerOrAdmin(sourceId, userId, actor.globalAdmin());
    if (!change.changesAccess() && !change.changesSettings()) {
      throw new ConnectionManagementException(ConnectionExceptionCodes.NO_FIELDS_TO_UPDATE);
    }
    var mode = requestedMode(change);

    transactionTemplate.executeWithoutResult(
        _ -> {
          var current = connections.lockById(sourceId);
          ResourceLifecyclePolicy.assertDataSourceActive(current.archivedAt(), OPERATION);
          // Everything is checked before anything is written, so a rejection stores neither part.
          var access = mode.map(selected -> accessChange.resolve(current, change, selected));
          var settings =
              change.settings().map(document -> settingsChange.resolve(current, document));
          access.ifPresent(
              selected -> {
                // Read under the same lock and before the write, so a re-saved form that selects
                // the mappers already stored is told apart from a real swap.
                var beforeEgress = storedEgressMapperId(sourceId);
                accessChange.store(sourceId, selected, userId);
                recordMapperChange(sourceId, current, beforeEgress, selected, actor);
              });
          settings.ifPresent(resolved -> settingsChange.store(current, resolved));
        });

    instanceFailover.publishAndAwaitSettled(sourceId);
    return retrieveConnection.get(sourceId, userId);
  }

  /**
   * Records the mappers the change actually moved, inside the transaction that moved them.
   *
   * <p>Settings carry no row of their own: they are plugin-declared values with no sensitivity
   * marker, and the access change beside them is what a reader is looking for.
   */
  private void recordMapperChange(
      UUID sourceId,
      ConnectionMetadata current,
      UUID beforeEgress,
      ConnectionAccess selected,
      Caller actor) {
    var afterIngress = selected.ingressMapperId().orElse(null);
    var afterEgress = selected.egressMapperId().orElse(null);
    if (Objects.equals(current.ingressMapperId(), afterIngress)
        && Objects.equals(beforeEgress, afterEgress)) {
      return;
    }
    auditRecorder.record(
        new AuditEvent(
            EntityType.DATA_SOURCE,
            sourceId,
            current.name(),
            Operation.MAPPER_CHANGED,
            actor,
            projection.mapperChanged(
                current.ingressMapperId(), afterIngress, beforeEgress, afterEgress),
            AuditEvent.CURRENT_CHANGE_VERSION));
  }

  /** The mapper the connection writes with today; only a socket connection has one. */
  private UUID storedEgressMapperId(UUID sourceId) {
    return dataSources
        .findById(sourceId)
        .map(source -> source instanceof SocketDataSource socket ? socket.egressMapperId() : null)
        .orElse(null);
  }

  /** The access mode the change sends; once any access field is sent, the mode is required. */
  private static Optional<AccessMode> requestedMode(ConnectionConfigurationChange change) {
    if (!change.changesAccess()) {
      return Optional.empty();
    }
    return Optional.of(AccessModeFormatPolicy.parseRequired(change.access()));
  }
}
