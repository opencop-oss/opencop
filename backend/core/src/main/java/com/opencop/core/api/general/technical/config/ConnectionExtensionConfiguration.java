// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.config;

import com.opencop.core.api.general.business.usecase.connection.DataSourceAuditProjection;
import com.opencop.core.api.general.business.usecase.connection.extension.ConnectionDeleteHooks;
import com.opencop.core.api.general.business.usecase.connection.extension.ExtensionConnections;
import com.opencop.core.api.general.business.usecase.connection.extension.ExtensionContexts;
import com.opencop.core.api.general.business.usecase.connection.extension.ExtensionFacilities;
import com.opencop.core.api.general.business.usecase.connection.extension.InvokeConnectionExtensionUsecase;
import com.opencop.core.api.general.business.usecase.connection.extension.ListConnectionExtensionsUsecase;
import com.opencop.core.api.general.business.usecase.connection.extension.dataimport.ExtensionImportInstructions;
import com.opencop.core.api.general.business.usecase.connection.extension.file.ExtensionFileStores;
import com.opencop.core.api.general.business.usecase.connection.extension.objectgroup.ExtensionGroupChangeReports;
import com.opencop.core.api.general.business.usecase.connection.extension.record.ExtensionRecordStores;
import com.opencop.core.api.general.business.usecase.connection.extension.secret.ExtensionSecretEntries;
import com.opencop.core.api.general.business.usecase.connection.extension.secret.ExtensionSecretEntryStores;
import com.opencop.core.api.general.business.usecase.connection.extension.task.ExtensionTaskDispatch;
import com.opencop.core.api.general.business.usecase.objectgroup.ExtensionObjectGroups;
import com.opencop.core.api.general.ports.gateway.audit.AuditRecorder;
import com.opencop.core.api.general.ports.gateway.authorization.ConnectionAuthorization;
import com.opencop.core.api.general.ports.gateway.connection.ConnectionIntegrationSettingsGateway;
import com.opencop.core.api.general.ports.gateway.connection.ConnectionLock;
import com.opencop.core.api.general.ports.gateway.connection.ConnectionMetadataGateway;
import com.opencop.core.api.general.ports.gateway.connection.extension.DeleteHookRunner;
import com.opencop.core.api.general.ports.gateway.connection.extension.DeleteHookTelemetry;
import com.opencop.core.api.general.ports.gateway.connection.extension.ExtensionSecretGateway;
import com.opencop.core.api.general.ports.gateway.dataimport.ImportInstructionPublisher;
import com.opencop.core.api.general.ports.gateway.objectgroup.GroupChangeReportPublisher;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupGateway;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupRecordPublisher;
import com.opencop.core.api.general.ports.gateway.repository.DataSourceRepository;
import com.opencop.core.api.general.ports.usecase.connection.extension.InvokeConnectionExtension;
import com.opencop.core.api.general.ports.usecase.connection.extension.ListConnectionExtensions;
import com.opencop.core.api.general.technical.endpoint.connection.extension.ExtensionResponseWriter;
import com.opencop.core.api.general.technical.gateway.connection.extension.ExecutorDeleteHookRunner;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchema;
import com.opencop.core.sdk.business.registry.integration.connection.extension.ConnectionExtensionRegistry;
import com.opencop.core.sdk.business.registry.integration.connection.settings.ConnectionSettingsRegistry;
import com.opencop.core.sdk.business.usecase.integration.connection.extension.ConnectionRecordStores;
import com.opencop.core.sdk.business.usecase.integration.connection.task.ConnectionTaskDispatcher;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.gateway.connection.NudgePublisher;
import com.opencop.core.sdk.ports.gateway.record.ConnectionRecordGateway;
import com.opencop.core.sdk.ports.gateway.secrets.ConnectionStore;
import com.opencop.core.sdk.ports.gateway.storage.ConnectionFileStorage;
import com.opencop.core.sdk.technical.gateway.db.connection.JdbcConnectionWriteGuard;
import com.opencop.core.sdk.technical.gateway.db.connection.TransactionalGuardedConnectionWrites;
import com.opencop.core.sdk.technical.gateway.db.record.JdbcConnectionRecordGateway;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/** Wires the serving of integrations' connection extensions. */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(ConnectionExtensionProperties.class)
public class ConnectionExtensionConfiguration {

  @Bean
  ExtensionConnections extensionConnections(
      DataSourceRepository dataSources,
      ConnectionAuthorization authorization,
      List<IntegrationConnectionSchema> schemas) {
    return new ExtensionConnections(dataSources, authorization, schemas);
  }

  @Bean
  InvokeConnectionExtension invokeConnectionExtension(
      ExtensionConnections extensionConnections,
      ConnectionAuthorization authorization,
      ConnectionExtensionRegistry extensions,
      ExtensionContexts contexts) {
    return new InvokeConnectionExtensionUsecase(
        extensionConnections, authorization, extensions, contexts);
  }

  @Bean
  ListConnectionExtensions listConnectionExtensions(
      ExtensionConnections extensionConnections,
      ConnectionAuthorization authorization,
      ConnectionExtensionRegistry extensions) {
    return new ListConnectionExtensionsUsecase(extensionConnections, authorization, extensions);
  }

  /** Writes extension operations' answers, and documents them as it writes them. */
  @Bean
  ExtensionResponseWriter extensionResponseWriter(ObjectMapper objectMapper) {
    return new ExtensionResponseWriter(objectMapper);
  }

  @Bean
  ConnectionExtensionOpenApiCustomizer connectionExtensionOpenApiCustomizer(
      ConnectionExtensionRegistry extensions, ExtensionResponseWriter extensionResponseWriter) {
    return new ConnectionExtensionOpenApiCustomizer(extensions, extensionResponseWriter);
  }

  @Bean
  ConnectionWriteGuard connectionWriteGuard(JdbcTemplate jdbcTemplate) {
    return new JdbcConnectionWriteGuard(jdbcTemplate);
  }

  @Bean
  GuardedConnectionWrites guardedConnectionWrites(
      ConnectionWriteGuard connectionWriteGuard, TransactionTemplate transactionTemplate) {
    return new TransactionalGuardedConnectionWrites(connectionWriteGuard, transactionTemplate);
  }

  @Bean
  ConnectionRecordGateway connectionRecordGateway(
      NamedParameterJdbcTemplate namedParameterJdbcTemplate, ObjectMapper objectMapper) {
    return new JdbcConnectionRecordGateway(namedParameterJdbcTemplate, objectMapper);
  }

  @Bean
  ConnectionRecordStores connectionRecordStores(
      ConnectionRecordGateway records,
      GuardedConnectionWrites guardedWrites,
      ConnectionExtensionProperties properties,
      NudgePublisher nudgePublisher) {
    return new ConnectionRecordStores(
        records, guardedWrites, properties.toLimits(), nudgePublisher);
  }

  @Bean
  ExtensionRecordStores extensionRecordStores(ConnectionRecordStores recordStores) {
    return new ExtensionRecordStores(recordStores);
  }

  @Bean
  ExtensionFileStores extensionFileStores(
      ConnectionFileStorage files, GuardedConnectionWrites guardedWrites) {
    return new ExtensionFileStores(files, guardedWrites);
  }

  @Bean
  ExtensionObjectGroups extensionObjectGroups(
      ObjectGroupGateway objectGroups,
      GuardedConnectionWrites guardedWrites,
      ConnectionMetadataGateway connections,
      ConnectionExtensionProperties properties,
      ObjectGroupRecordPublisher objectGroupRecords,
      AuditRecorder auditRecorder,
      DataSourceAuditProjection auditProjection) {
    return new ExtensionObjectGroups(
        objectGroups,
        guardedWrites,
        connections,
        properties.getObjectGroups().getMaxPerConnection(),
        objectGroupRecords,
        auditRecorder,
        auditProjection);
  }

  @Bean
  ExtensionSecretEntryStores extensionSecretEntryStores(
      ExtensionSecretGateway extensionSecrets, GuardedConnectionWrites guardedWrites) {
    return new ExtensionSecretEntryStores(extensionSecrets, guardedWrites);
  }

  @Bean
  ExtensionTaskDispatch extensionTaskDispatch(ConnectionTaskDispatcher taskDispatcher) {
    return new ExtensionTaskDispatch(taskDispatcher);
  }

  @Bean
  ExtensionImportInstructions extensionImportInstructions(
      ImportInstructionPublisher importInstructions, GuardedConnectionWrites guardedWrites) {
    return new ExtensionImportInstructions(importInstructions, guardedWrites);
  }

  @Bean
  ExtensionGroupChangeReports extensionGroupChangeReports(
      GroupChangeReportPublisher groupChanges, GuardedConnectionWrites guardedWrites) {
    return new ExtensionGroupChangeReports(groupChanges, guardedWrites);
  }

  @Bean
  ExtensionContexts extensionContexts(
      ConnectionSettingsRegistry settingsRegistry,
      ConnectionIntegrationSettingsGateway settingsGateway,
      ConnectionStore connectionStore,
      ExtensionRecordStores records,
      ExtensionFileStores files,
      ExtensionObjectGroups objectGroups,
      ExtensionSecretEntryStores secretEntries,
      ExtensionTaskDispatch tasks,
      ExtensionImportInstructions importInstructions,
      ExtensionGroupChangeReports groupChanges) {
    return new ExtensionContexts(
        settingsRegistry,
        settingsGateway,
        connectionStore,
        new ExtensionFacilities(
            records, files, objectGroups, secretEntries, tasks, importInstructions, groupChanges));
  }

  /**
   * Runs each delete hook apart, so the deletion can stop waiting for one that runs too long. On
   * shutdown, running hooks are interrupted rather than awaited: one ignoring interrupts must not
   * hold the shutdown.
   */
  @Bean(destroyMethod = "shutdownNow")
  ExecutorService connectionDeleteHookExecutor() {
    return Executors.newVirtualThreadPerTaskExecutor();
  }

  @Bean
  DeleteHookRunner deleteHookRunner(ExecutorService connectionDeleteHookExecutor) {
    return new ExecutorDeleteHookRunner(connectionDeleteHookExecutor);
  }

  @Bean
  ExtensionSecretEntries extensionSecretEntries(
      ConnectionExtensionRegistry extensions,
      ExtensionSecretGateway extensionSecrets,
      ConnectionLock connectionLock,
      DeleteHookTelemetry telemetry) {
    return new ExtensionSecretEntries(extensions, extensionSecrets, connectionLock, telemetry);
  }

  @Bean
  ConnectionDeleteHooks connectionDeleteHooks(
      ExtensionConnections extensionConnections,
      ConnectionExtensionRegistry extensions,
      ExtensionContexts contexts,
      DeleteHookTelemetry telemetry,
      DeleteHookRunner deleteHookRunner,
      ConnectionExtensionProperties properties) {
    return new ConnectionDeleteHooks(
        extensionConnections,
        extensions,
        contexts,
        telemetry,
        deleteHookRunner,
        properties.getDeleteHookTimeout());
  }
}
