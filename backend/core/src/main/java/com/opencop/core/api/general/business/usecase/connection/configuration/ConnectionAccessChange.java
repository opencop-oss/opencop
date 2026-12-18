// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.configuration;

import com.opencop.core.api.general.business.model.connection.ConnectionMetadata;
import com.opencop.core.api.general.business.model.connection.access.ConnectionAccess;
import com.opencop.core.api.general.business.model.connection.configuration.ConnectionConfigurationChange;
import com.opencop.core.api.general.business.policy.connection.ConnectionIntegrationReferencePolicy;
import com.opencop.core.api.general.business.policy.connection.TcpMapperFramingPolicy;
import com.opencop.core.api.general.business.policy.connection.access.AllowedAccessModesPolicy;
import com.opencop.core.api.general.business.policy.connection.access.ConnectionAccessPolicy;
import com.opencop.core.api.general.business.service.SelectedMapperLock;
import com.opencop.core.api.general.business.usecase.connection.integration.ConnectionIntegrationSelection;
import com.opencop.core.api.general.business.usecase.connection.mapping.ConnectionMapperSelection;
import com.opencop.core.api.general.business.usecase.connection.mapping.StoredTcpFraming;
import com.opencop.core.api.general.ports.gateway.connection.ConnectionMetadataGateway;
import com.opencop.core.sdk.business.model.integration.connection.mapping.MapperDeclaration;
import com.opencop.core.sdk.business.model.integration.connection.mapping.MapperFramingDeclaration;
import com.opencop.core.sdk.business.registry.integration.connection.mapping.ConnectionMappingRegistry;
import com.opencop.core.sdk.model.datasource.AccessMode;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Checks and stores the access part of a connection's configuration change: its access mode with
 * the mappers it reads and writes with.
 *
 * <p>The selection is checked exactly as a creation checks it, against what the connection already
 * stores: its transport, its integration's mapping declaration and, for a declaration that pairs
 * mappers with framings, the framing it splits its stream with.
 */
@Component
public class ConnectionAccessChange {

  private final ConnectionMetadataGateway connections;
  private final ConnectionIntegrationSelection integrationSelection;
  private final ConnectionMappingRegistry mappingRegistry;
  private final ConnectionMapperSelection mapperSelection;
  private final StoredTcpFraming storedFraming;
  private final SelectedMapperLock selectedMapperLock;

  public ConnectionAccessChange(
      ConnectionMetadataGateway connections,
      ConnectionIntegrationSelection integrationSelection,
      ConnectionMappingRegistry mappingRegistry,
      ConnectionMapperSelection mapperSelection,
      StoredTcpFraming storedFraming,
      SelectedMapperLock selectedMapperLock) {
    this.connections = connections;
    this.integrationSelection = integrationSelection;
    this.mappingRegistry = mappingRegistry;
    this.mapperSelection = mapperSelection;
    this.storedFraming = storedFraming;
    this.selectedMapperLock = selectedMapperLock;
  }

  /**
   * The access the change selects, once the connection's transport allows its mode, its integration
   * is still usable and permits its mappers, and those mappers can be selected. Checked in the
   * order a creation checks them.
   *
   * @param mode the access mode the change sends
   */
  public ConnectionAccess resolve(
      ConnectionMetadata current, ConnectionConfigurationChange change, AccessMode mode) {
    AllowedAccessModesPolicy.assertTransportAllows(current.transportKind(), mode);
    var access =
        ConnectionAccessPolicy.resolveSelection(mode, change.mapperId(), change.egressMapperId());
    var integration = ConnectionIntegrationReferencePolicy.requireBound(current);
    integrationSelection.requireSelectableForUpdate(integration);
    var protocol = AllowedAccessModesPolicy.protocol(current.transportKind());
    var declaration =
        ConnectionIntegrationReferencePolicy.requireDeclaration(
            mappingRegistry.find(integration, protocol), integration, protocol.name());
    // A connection storing no framing has no pair an ingress mapper could be checked against, so
    // a declaration that pairs them refuses it one.
    switch (declaration) {
      case MapperFramingDeclaration framed ->
          mapperSelection.framed(
              framed,
              access,
              storedFraming.find(current.id()).flatMap(TcpMapperFramingPolicy::resolved));
      case MapperDeclaration mapperOnly ->
          access
              .ingressMapperId()
              .ifPresent(mapperId -> mapperSelection.ingress(mapperOnly, mapperId));
    }
    return access;
  }

  /** Stores the access, holding its mappers against removal until the change commits. */
  public void store(UUID sourceId, ConnectionAccess access, UUID userId) {
    selectedMapperLock.hold(access);
    connections.applyAccess(sourceId, access, userId);
  }
}
