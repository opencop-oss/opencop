// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.RETURNS_MOCKS;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.business.usecase.connection.DataSourceAuditProjection;
import com.opencop.core.api.general.business.usecase.connection.extension.dataimport.ExtensionImportInstructions;
import com.opencop.core.api.general.business.usecase.connection.extension.file.ExtensionFileStores;
import com.opencop.core.api.general.business.usecase.connection.extension.objectgroup.ExtensionGroupChangeReports;
import com.opencop.core.api.general.business.usecase.connection.extension.record.ExtensionRecordStores;
import com.opencop.core.api.general.business.usecase.connection.extension.secret.ExtensionSecretEntryStores;
import com.opencop.core.api.general.business.usecase.connection.extension.task.ExtensionTaskDispatch;
import com.opencop.core.api.general.business.usecase.objectgroup.ExtensionObjectGroups;
import com.opencop.core.api.general.ports.gateway.audit.AuditRecorder;
import com.opencop.core.api.general.ports.gateway.connection.ConnectionIntegrationSettingsGateway;
import com.opencop.core.api.general.ports.gateway.connection.ConnectionMetadataGateway;
import com.opencop.core.api.general.ports.gateway.connection.extension.ExtensionSecretGateway;
import com.opencop.core.api.general.ports.gateway.dataimport.ImportInstructionPublisher;
import com.opencop.core.api.general.ports.gateway.objectgroup.GroupChangeReportPublisher;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupGateway;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupRecordPublisher;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.model.integration.connection.extension.RecordLimits;
import com.opencop.core.sdk.business.registry.integration.connection.settings.ConnectionSettingsRegistry;
import com.opencop.core.sdk.business.usecase.integration.connection.extension.ConnectionRecordStores;
import com.opencop.core.sdk.business.usecase.integration.connection.task.ConnectionTaskDispatcher;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.gateway.connection.NudgePublisher;
import com.opencop.core.sdk.ports.gateway.record.ConnectionRecordGateway;
import com.opencop.core.sdk.ports.gateway.secrets.ConnectionStore;
import com.opencop.core.sdk.ports.gateway.storage.ConnectionFileStorage;
import com.opencop.core.sdk.technical.gateway.db.connection.TransactionalGuardedConnectionWrites;
import java.util.Optional;
import java.util.UUID;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Builds the extension contexts the host lends, for tests. Every gateway a test does not give is a
 * mock, and writes run in a mocked transaction. The write guard finds no connection, so writes are
 * refused, unless a test holds the connections of an integration.
 */
final class ExtensionContextsFixture {

  private static final RecordLimits RECORD_LIMITS = new RecordLimits(1_000, 10);
  private static final int OBJECT_GROUP_LIMIT = 10;

  private final ConnectionSettingsRegistry settingsRegistry;
  private ConnectionIntegrationSettingsGateway settingsGateway =
      mock(ConnectionIntegrationSettingsGateway.class);
  private ConnectionStore connectionStore = mock(ConnectionStore.class);
  private ExtensionSecretGateway extensionSecrets = mock(ExtensionSecretGateway.class);
  // Each integration's files on a connection are a store of their own, lent whether or not a test
  // touches them.
  private ConnectionFileStorage fileStorage = mock(ConnectionFileStorage.class, RETURNS_MOCKS);
  private ConnectionRecordGateway recordGateway = mock(ConnectionRecordGateway.class);
  private final ConnectionWriteGuard guard = mock(ConnectionWriteGuard.class);

  private ExtensionContextsFixture(ConnectionSettingsRegistry settingsRegistry) {
    this.settingsRegistry = settingsRegistry;
  }

  /** Contexts for connections of the integrations the registry knows. */
  static ExtensionContextsFixture contexts(ConnectionSettingsRegistry settingsRegistry) {
    return new ExtensionContextsFixture(settingsRegistry);
  }

  /** Where the connections' stored settings overrides are read. */
  ExtensionContextsFixture readingSettingsFrom(ConnectionIntegrationSettingsGateway gateway) {
    this.settingsGateway = gateway;
    return this;
  }

  /** Where the secret material the connections' setups reference is read. */
  ExtensionContextsFixture readingSetupSecretsFrom(ConnectionStore store) {
    this.connectionStore = store;
    return this;
  }

  /** Where each extension's secret entry is kept. */
  ExtensionContextsFixture keepingSecretEntriesIn(ExtensionSecretGateway gateway) {
    this.extensionSecrets = gateway;
    return this;
  }

  /** Where the connections' files are kept. */
  ExtensionContextsFixture keepingFilesIn(ConnectionFileStorage storage) {
    this.fileStorage = storage;
    return this;
  }

  /** Where the extensions' records are kept. */
  ExtensionContextsFixture keepingRecordsIn(ConnectionRecordGateway gateway) {
    this.recordGateway = gateway;
    return this;
  }

  /** Holds every connection as live and bound to the integration, so its writes go ahead. */
  ExtensionContextsFixture holdingConnectionsOf(UUID integrationId) {
    var held = Optional.of(new HeldConnection(false, integrationId));
    when(guard.hold(any())).thenReturn(held);
    when(guard.hold(any(), any())).thenReturn(held);
    return this;
  }

  ExtensionContexts build() {
    var writes =
        new TransactionalGuardedConnectionWrites(
            guard, new TransactionTemplate(mock(PlatformTransactionManager.class)));
    return new ExtensionContexts(
        settingsRegistry,
        settingsGateway,
        connectionStore,
        new ExtensionFacilities(
            new ExtensionRecordStores(
                new ConnectionRecordStores(
                    recordGateway, writes, RECORD_LIMITS, mock(NudgePublisher.class))),
            new ExtensionFileStores(fileStorage, writes),
            new ExtensionObjectGroups(
                mock(ObjectGroupGateway.class),
                writes,
                mock(ConnectionMetadataGateway.class),
                OBJECT_GROUP_LIMIT,
                mock(ObjectGroupRecordPublisher.class),
                mock(AuditRecorder.class),
                new DataSourceAuditProjection()),
            new ExtensionSecretEntryStores(extensionSecrets, writes),
            new ExtensionTaskDispatch(mock(ConnectionTaskDispatcher.class)),
            new ExtensionImportInstructions(mock(ImportInstructionPublisher.class), writes),
            new ExtensionGroupChangeReports(mock(GroupChangeReportPublisher.class), writes)));
  }
}
