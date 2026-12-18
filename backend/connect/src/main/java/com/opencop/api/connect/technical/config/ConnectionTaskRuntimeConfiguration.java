// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.config;

import com.opencop.api.connect.business.model.ConnectInstance;
import com.opencop.api.connect.business.usecase.file.ConnectionFileStoresUsecase;
import com.opencop.api.connect.business.usecase.media.ConnectionMediaUsecase;
import com.opencop.api.connect.business.usecase.record.ExtensionRecordsUsecase;
import com.opencop.api.connect.business.usecase.task.RunConnectionTasksUsecase;
import com.opencop.api.connect.business.usecase.task.TaskDispatchUsecase;
import com.opencop.api.connect.ports.gateway.dataimport.ImportPublisher;
import com.opencop.api.connect.ports.gateway.hostrecord.HostRecordPublisher;
import com.opencop.api.connect.ports.usecase.connection.ConnectionWrites;
import com.opencop.api.connect.ports.usecase.event.EventHandler;
import com.opencop.api.connect.ports.usecase.file.ConnectionFileStores;
import com.opencop.api.connect.ports.usecase.media.ConnectionMediaStores;
import com.opencop.api.connect.ports.usecase.record.ExtensionRecords;
import com.opencop.api.connect.ports.usecase.task.RunConnectionTasks;
import com.opencop.api.connect.ports.usecase.task.TaskDispatch;
import com.opencop.api.connect.technical.gateway.capability.CapabilityInvocation;
import com.opencop.api.connect.technical.gateway.media.TempFileMediaSpool;
import com.opencop.api.connect.technical.gateway.postgres.JdbcConnectionTaskQueue;
import com.opencop.api.connect.technical.gateway.resource.ChannelWrites;
import com.opencop.api.connect.technical.gateway.resource.ConnectionResourceSupport;
import com.opencop.api.connect.technical.gateway.task.ConnectionTaskAttempts;
import com.opencop.api.connect.technical.gateway.task.ConnectionTaskLanes;
import com.opencop.core.sdk.business.usecase.integration.connection.extension.ConnectionRecordStores;
import com.opencop.core.sdk.business.usecase.integration.connection.task.ConnectionTaskDispatcher;
import com.opencop.core.sdk.ports.gateway.blob.BlobClient;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.gateway.connection.NudgePublisher;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import com.opencop.core.sdk.ports.gateway.secrets.ConnectionStore;
import com.opencop.core.sdk.ports.gateway.storage.ConnectionFileStorage;
import com.opencop.core.sdk.technical.gateway.blob.BlobConnectionFileStorage;
import com.opencop.core.sdk.technical.gateway.db.connection.JdbcConnectionWriteGuard;
import com.opencop.core.sdk.technical.gateway.db.connection.PostgresNudgePublisher;
import com.opencop.core.sdk.technical.gateway.db.connection.TransactionalGuardedConnectionWrites;
import com.opencop.core.sdk.technical.gateway.db.record.JdbcConnectionRecordGateway;
import com.opencop.core.sdk.technical.gateway.db.task.ConnectionTaskPayloads;
import com.opencop.core.sdk.technical.gateway.db.task.JdbcConnectionTaskStore;
import com.opencop.core.sdk.technical.gateway.media.JdbcKeptMediaFiles;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/**
 * Everything that runs connection tasks: how a task is carried through its attempts, the files and
 * records tasks keep, and the lanes that claim and run them.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(ConnectionExtensionRecordProperties.class)
public class ConnectionTaskRuntimeConfiguration {

  /** The files integrations store for their connections, in the deployment's blob storage. */
  @Bean
  ConnectionFileStorage connectionFileStorage(BlobClient blobClient) {
    return new BlobConnectionFileStorage(blobClient);
  }

  /** Carries the tasks this instance claims through their attempts, under the instance's id. */
  @Bean
  RunConnectionTasks runConnectionTasks(
      NamedParameterJdbcTemplate jdbc,
      ConnectInstance instance,
      ConnectProperties connectProperties) {
    var tasks = connectProperties.getTasks();
    return new RunConnectionTasksUsecase(
        new JdbcConnectionTaskQueue(jdbc),
        instance.id(),
        tasks.getTimeLimit(),
        tasks.getMaxAttempts(),
        tasks.getBackoffBase(),
        tasks.getBackoffMax(),
        tasks.getClaimMargin());
  }

  /** Holds a connection for a task's write to its facilities, as every host writer does. */
  @Bean
  ConnectionWriteGuard connectionWriteGuard(NamedParameterJdbcTemplate jdbc) {
    return new JdbcConnectionWriteGuard(jdbc.getJdbcTemplate());
  }

  /** Runs a task's write to its connection's facilities holding the connection. */
  @Bean
  GuardedConnectionWrites guardedConnectionWrites(
      ConnectionWriteGuard connectionWriteGuard, PlatformTransactionManager transactionManager) {
    return new TransactionalGuardedConnectionWrites(
        connectionWriteGuard, new TransactionTemplate(transactionManager));
  }

  /** Tells the Connect instances of a change a task made that they may reconcile for. */
  @Bean
  NudgePublisher nudgePublisher(NamedParameterJdbcTemplate jdbc, ObjectMapper objectMapper) {
    return new PostgresNudgePublisher(jdbc.getJdbcTemplate(), objectMapper);
  }

  /** The records integrations' extensions keep, as tasks write them, within Core's limits. */
  @Bean
  ExtensionRecords extensionRecords(
      NamedParameterJdbcTemplate jdbc,
      ObjectMapper objectMapper,
      GuardedConnectionWrites guardedWrites,
      NudgePublisher nudgePublisher,
      ConnectionExtensionRecordProperties properties) {
    return new ExtensionRecordsUsecase(
        new ConnectionRecordStores(
            new JdbcConnectionRecordGateway(jdbc, objectMapper),
            guardedWrites,
            properties.toLimits(),
            nudgePublisher));
  }

  /** The files integrations keep on their connections, as tasks write them under the guard. */
  @Bean
  ConnectionFileStores connectionFiles(
      ConnectionFileStorage fileStorage, GuardedConnectionWrites guardedWrites) {
    return new ConnectionFileStoresUsecase(fileStorage, guardedWrites);
  }

  /**
   * Keeps the files connections bring as their sources' media, under the upload rules, written
   * under the write guard.
   */
  @Bean
  ConnectionMediaStores connectionMedia(
      MediaStore mediaStore,
      NamedParameterJdbcTemplate jdbc,
      GuardedConnectionWrites guardedWrites) {
    return new ConnectionMediaUsecase(
        new TempFileMediaSpool(),
        mediaStore,
        new JdbcKeptMediaFiles(jdbc.getJdbcTemplate()),
        guardedWrites);
  }

  /** Stores the connection tasks on-connect actions ask for, as every host dispatcher does. */
  @Bean
  TaskDispatch taskDispatch(
      NamedParameterJdbcTemplate jdbc,
      ConnectionWriteGuard connectionWriteGuard,
      ObjectMapper objectMapper,
      PlatformTransactionManager transactionManager) {
    return new TaskDispatchUsecase(
        new ConnectionTaskDispatcher(
            new JdbcConnectionTaskStore(
                jdbc.getJdbcTemplate(),
                connectionWriteGuard,
                new ConnectionTaskPayloads(objectMapper),
                new TransactionTemplate(transactionManager))));
  }

  /**
   * What every connection running here lends its on-connect actions and task handlers from. The
   * connection manager writes their sends, and is resolved when the first is written: it runs the
   * connectors, which are built with these resources.
   */
  @Bean
  ConnectionResourceSupport connectionResourceSupport(
      ConnectionStore connectionStore,
      EventHandler<byte[]> rawMessages,
      HostRecordPublisher hostRecords,
      ImportPublisher imports,
      ConnectionFileStores connectionFiles,
      ConnectionMediaStores connectionMedia,
      ExtensionRecords extensionRecords,
      TaskDispatch taskDispatch,
      @Lazy ConnectionWrites connectionWrites,
      ConnectProperties connectProperties) {
    return new ConnectionResourceSupport(
        connectionStore,
        rawMessages,
        hostRecords,
        imports,
        connectionFiles,
        connectionMedia,
        extensionRecords,
        taskDispatch,
        new ChannelWrites(connectionWrites, connectProperties.getTasks().getSendTimeout()));
  }

  /** Runs the connection tasks of the connections this instance runs; stops them as it stops. */
  @Bean(destroyMethod = "close")
  ConnectionTaskLanes connectionTaskLanes(
      RunConnectionTasks tasks,
      ObjectMapper objectMapper,
      ConnectProperties connectProperties,
      CapabilityInvocation capabilityInvocation) {
    var properties = connectProperties.getTasks();
    var lanes =
        new ConnectionTaskLanes(
            tasks,
            properties.getPerConnection(),
            properties.getPerInstance(),
            new ConnectionTaskAttempts(
                new ConnectionTaskPayloads(objectMapper), capabilityInvocation));
    // Before any connection starts here and claims, so only an earlier run's claims are handed
    // back.
    lanes.handBackEarlierClaims();
    lanes.sweepEvery(properties.getSweepInterval());
    return lanes;
  }
}
