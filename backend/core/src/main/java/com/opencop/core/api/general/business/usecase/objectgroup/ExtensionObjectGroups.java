// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.objectgroup;

import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;
import com.opencop.core.api.general.business.usecase.connection.DataSourceAuditProjection;
import com.opencop.core.api.general.business.usecase.connection.extension.ExtensionFacilityProvider;
import com.opencop.core.api.general.ports.gateway.audit.AuditRecorder;
import com.opencop.core.api.general.ports.gateway.connection.ConnectionMetadataGateway;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupGateway;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupRecordPublisher;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionObjectGroups;

/** A connection's Object Groups, as an extension's context lends them. */
public final class ExtensionObjectGroups
    implements ExtensionFacilityProvider<WritableConnectionObjectGroups> {

  private final ObjectGroupGateway groups;
  private final GuardedConnectionWrites guardedWrites;
  private final ConnectionMetadataGateway connections;
  private final int maxGroups;
  private final ObjectGroupRecordPublisher groupRecords;
  private final AuditRecorder auditRecorder;
  private final DataSourceAuditProjection projection;

  /**
   * @param maxGroups the most Object Groups one connection may hold
   */
  public ExtensionObjectGroups(
      ObjectGroupGateway groups,
      GuardedConnectionWrites guardedWrites,
      ConnectionMetadataGateway connections,
      int maxGroups,
      ObjectGroupRecordPublisher groupRecords,
      AuditRecorder auditRecorder,
      DataSourceAuditProjection projection) {
    this.groups = groups;
    this.guardedWrites = guardedWrites;
    this.connections = connections;
    this.maxGroups = maxGroups;
    this.groupRecords = groupRecords;
    this.auditRecorder = auditRecorder;
    this.projection = projection;
  }

  @Override
  public WritableConnectionObjectGroups lend(ExtensionScope scope) {
    return new ConnectionObjectGroupsUsecase(
        scope.sourceId(),
        scope.integration(),
        scope.caller(),
        groups,
        guardedWrites,
        connections,
        maxGroups,
        groupRecords,
        auditRecorder,
        projection);
  }
}
