// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.component.general.audit;

import com.opencop.core.api.component.support.CoreComponentWebTestConfig;
import com.opencop.core.api.general.business.model.connection.CurrentBrokerProvider;
import com.opencop.core.api.general.business.orchestrator.ConnectorRestart;
import com.opencop.core.api.general.business.service.AmbiguousPersistenceOutcomeHandler;
import com.opencop.core.api.general.business.service.ConnectionArchiveLifecycleService;
import com.opencop.core.api.general.business.service.DataSourceRuntimeService;
import com.opencop.core.api.general.business.usecase.connection.DataSourceAuditProjection;
import com.opencop.core.api.general.business.usecase.connection.extension.secret.ExtensionSecretEntries;
import com.opencop.core.api.general.business.usecase.connection.persistence.CompensatedTransaction;
import com.opencop.core.api.general.business.usecase.connection.persistence.ConnectionSetupPersistence;
import com.opencop.core.api.general.business.usecase.connection.persistence.ConnectionSetupRechecks;
import com.opencop.core.api.general.business.usecase.layer.CreateLayerUsecase;
import com.opencop.core.api.general.business.usecase.layer.LayerAuditProjection;
import com.opencop.core.api.general.business.usecase.source.SourceLayerRelationshipUsecase;
import com.opencop.core.api.general.business.usecase.source.SourceUsersUsecase;
import com.opencop.core.api.general.ports.gateway.cache.EventGeoCacheEvictionGateway;
import com.opencop.core.api.general.ports.gateway.connection.ConnectionIntegrationSettingsGateway;
import com.opencop.core.api.general.ports.gateway.kafka.ByodSourceStatePublisher;
import com.opencop.core.api.general.ports.gateway.kafka.KafkaProvisioningService;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupGateway;
import com.opencop.core.api.general.ports.gateway.repository.DataSourceRepository;
import com.opencop.core.api.general.ports.technical.gateway.UserService;
import com.opencop.core.api.general.technical.config.ConnectionFacilityConfiguration;
import com.opencop.core.api.general.technical.config.ConnectionTaskConfiguration;
import com.opencop.core.api.general.technical.gateway.db.audit.JpaAuditHistoryStore;
import com.opencop.core.api.general.technical.gateway.db.connection.JdbcDataSourceRepository;
import com.opencop.core.api.general.technical.gateway.db.connection.JpaConnectionMetadataGateway;
import com.opencop.core.api.general.technical.gateway.db.connection.PatchableDataSourceEntity;
import com.opencop.core.api.general.technical.gateway.db.user.InternalUserService;
import com.opencop.core.api.general.technical.gateway.scim.group.InternalGroupEntity;
import com.opencop.core.api.general.technical.gateway.scim.relationship.InternalUserGroupRelationshipEntity;
import com.opencop.core.api.general.technical.gateway.scim.user.InternalUserEntity;
import com.opencop.core.api.general.technical.gateway.scim.user.InternalUserRepository;
import com.opencop.core.api.general.technical.service.SourceRelationshipAuthorizationService;
import com.opencop.core.api.iam.business.usecase.access.layer.LayerManagersFactory;
import com.opencop.core.api.iam.business.usecase.access.server.ServerManagersFactory;
import com.opencop.core.api.iam.ports.gateway.repository.LayerMemberRepository;
import com.opencop.core.api.iam.ports.gateway.repository.LayersRepository;
import com.opencop.core.api.iam.ports.gateway.repository.ServerLayerRepository;
import com.opencop.core.api.iam.ports.gateway.repository.ServerUserRepository;
import com.opencop.core.api.iam.ports.usecase.access.layer.LayerManager;
import com.opencop.core.api.iam.ports.usecase.access.server.ServerManager;
import com.opencop.core.api.iam.technical.gateway.db.layers.layer.LayersService;
import com.opencop.core.api.iam.technical.gateway.db.layers.member.LayerMembersService;
import com.opencop.core.api.iam.technical.gateway.db.server.layer.IamServerLayerRepository;
import com.opencop.core.api.iam.technical.gateway.db.server.layer.ServerLayerAccessService;
import com.opencop.core.api.iam.technical.gateway.db.server.layer.entity.ServerLayerAccessEntity;
import com.opencop.core.api.iam.technical.gateway.db.server.user.IamServerUserRepository;
import com.opencop.core.api.iam.technical.gateway.db.server.user.ServerUserAccessService;
import com.opencop.core.api.iam.technical.gateway.db.server.user.entity.ServerUserAccessEntity;
import com.opencop.core.sdk.business.model.iam.access.Layer;
import com.opencop.core.sdk.business.model.iam.access.LayerMember;
import com.opencop.core.sdk.business.model.iam.access.Server;
import com.opencop.core.sdk.component.database.ComponentTestDatabaseConfig;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.gateway.connection.NudgePublisher;
import com.opencop.core.sdk.ports.gateway.record.ConnectionRecordGateway;
import com.opencop.core.sdk.ports.gateway.secrets.ConnectionStore;
import com.opencop.core.sdk.ports.gateway.storage.ConnectionFileStorage;
import com.opencop.core.sdk.technical.gateway.broker.kafka.properties.LocalProviderProperties;
import com.opencop.core.sdk.technical.gateway.broker.kafka.properties.ProviderConfig;
import com.opencop.core.sdk.technical.gateway.db.audit.AuditHistoryEntity;
import com.opencop.core.sdk.technical.gateway.db.audit.AuditHistoryJpaRepository;
import com.opencop.core.sdk.technical.gateway.db.connection.JdbcConnectionWriteGuard;
import com.opencop.core.sdk.technical.gateway.db.connection.TransactionalGuardedConnectionWrites;
import com.opencop.core.sdk.technical.gateway.db.iam.group.GroupEntity;
import com.opencop.core.sdk.technical.gateway.db.iam.group.GroupLayerMemberEntity;
import com.opencop.core.sdk.technical.gateway.db.iam.group.GroupMemberEntity;
import com.opencop.core.sdk.technical.gateway.db.iam.group.IamGroupLayerMemberRepository;
import com.opencop.core.sdk.technical.gateway.db.iam.group.IamGroupMembersRepository;
import com.opencop.core.sdk.technical.gateway.db.iam.group.IamGroupRepository;
import com.opencop.core.sdk.technical.gateway.db.iam.layer.IamLayerRepository;
import com.opencop.core.sdk.technical.gateway.db.iam.layer.LayerEntity;
import com.opencop.core.sdk.technical.gateway.db.iam.layergroup.IamLayerGroupLayerRepository;
import com.opencop.core.sdk.technical.gateway.db.iam.layergroup.IamLayerGroupMembersRepository;
import com.opencop.core.sdk.technical.gateway.db.iam.layergroup.IamLayerGroupRepository;
import com.opencop.core.sdk.technical.gateway.db.iam.layergroup.IamLayerGroupUserGroupRepository;
import com.opencop.core.sdk.technical.gateway.db.iam.layergroup.LayerGroupEntity;
import com.opencop.core.sdk.technical.gateway.db.iam.layergroup.LayerGroupLayerEntity;
import com.opencop.core.sdk.technical.gateway.db.iam.layergroup.LayerGroupMemberEntity;
import com.opencop.core.sdk.technical.gateway.db.iam.layergroup.LayerGroupUserGroupEntity;
import com.opencop.core.sdk.technical.gateway.db.iam.member.IamLayerMembersRepository;
import com.opencop.core.sdk.technical.gateway.db.iam.member.LayerMemberEntity;
import jakarta.persistence.EntityManager;
import java.util.Map;
import org.mockito.Mockito;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * A layer and data-source context wired to the <em>real</em> {@link JpaAuditHistoryStore}.
 *
 * <p>{@code LayerWebTestApplication} and {@code ConnectionWebTestApplication} mock the recorder,
 * because their tests assert layer and connection behaviour. That leaves the ledger's central
 * promise — the change and its row commit or roll back together — unproven for exactly the two
 * entity types that carry the most history, which is what this context exists to test.
 */
@SpringBootConfiguration
@EnableAutoConfiguration
@EntityScan(
    basePackageClasses = {
      LayerEntity.class,
      LayerMemberEntity.class,
      ServerLayerAccessEntity.class,
      ServerUserAccessEntity.class,
      GroupEntity.class,
      GroupMemberEntity.class,
      GroupLayerMemberEntity.class,
      LayerGroupEntity.class,
      LayerGroupMemberEntity.class,
      LayerGroupLayerEntity.class,
      LayerGroupUserGroupEntity.class,
      InternalUserEntity.class,
      InternalGroupEntity.class,
      InternalUserGroupRelationshipEntity.class,
      AuditHistoryEntity.class,
      PatchableDataSourceEntity.class
    })
@EnableJpaRepositories(
    basePackageClasses = {
      IamLayerRepository.class,
      IamLayerMembersRepository.class,
      IamServerLayerRepository.class,
      IamServerUserRepository.class,
      IamGroupRepository.class,
      IamGroupMembersRepository.class,
      IamGroupLayerMemberRepository.class,
      IamLayerGroupRepository.class,
      IamLayerGroupMembersRepository.class,
      IamLayerGroupLayerRepository.class,
      IamLayerGroupUserGroupRepository.class,
      InternalUserRepository.class,
      AuditHistoryJpaRepository.class
    })
@Import({
  ComponentTestDatabaseConfig.class,
  CoreComponentWebTestConfig.class,
  CreateLayerUsecase.class,
  SourceLayerRelationshipUsecase.class,
  SourceUsersUsecase.class,
  ConnectionArchiveLifecycleService.class,
  ConnectionTaskConfiguration.class,
  ConnectionFacilityConfiguration.class,
  ConnectionSetupPersistence.class,
  DataSourceRuntimeService.class,
  JdbcDataSourceRepository.class,
  JpaConnectionMetadataGateway.class,
  InternalUserService.class,
  JpaAuditHistoryStore.class
})
public class ResourceAuditWebTestApplication {

  @Bean
  LayerAuditProjection layerAuditProjection() {
    return new LayerAuditProjection();
  }

  @Bean
  DataSourceAuditProjection dataSourceAuditProjection() {
    return new DataSourceAuditProjection();
  }

  @Bean
  CurrentBrokerProvider currentBrokerProvider(ProviderConfig providerConfig) {
    return new CurrentBrokerProvider(providerConfig.name());
  }

  @Bean
  ProviderConfig providerConfig() {
    return new LocalProviderProperties("localhost:9092", "localhost:9092", 1_048_576L, 1);
  }

  // Mocked: these reach a broker, Vault or Redis. The archive path's irreversible side effects all
  // run before the transaction under test, so stubbing them changes nothing about what it proves.
  @Bean
  KafkaProvisioningService kafkaProvisioningService() {
    return org.mockito.Mockito.mock(KafkaProvisioningService.class);
  }

  @Bean
  ConnectionStore connectionStore() {
    return org.mockito.Mockito.mock(ConnectionStore.class);
  }

  @Bean
  EventGeoCacheEvictionGateway eventGeoCacheEvictionGateway() {
    return org.mockito.Mockito.mock(EventGeoCacheEvictionGateway.class);
  }

  @Bean
  ByodSourceStatePublisher byodSourceStatePublisher() {
    return org.mockito.Mockito.mock(ByodSourceStatePublisher.class);
  }

  @Bean
  NudgePublisher nudgePublisher() {
    return Mockito.mock(NudgePublisher.class);
  }

  // Mocked: the archive also drops the source's Object Group memberships, which keep no history.
  @Bean
  ObjectGroupGateway objectGroupGateway() {
    return Mockito.mock(ObjectGroupGateway.class);
  }

  // Mocked: these tests are about what the ledger records, not who may record it.
  @Bean
  SourceRelationshipAuthorizationService sourceRelationshipAuthorizationService() {
    return org.mockito.Mockito.mock(SourceRelationshipAuthorizationService.class);
  }

  @Bean
  ConnectionSetupRechecks connectionSetupRechecks() {
    return org.mockito.Mockito.mock(ConnectionSetupRechecks.class);
  }

  @Bean
  ConnectionIntegrationSettingsGateway connectionIntegrationSettingsGateway() {
    return org.mockito.Mockito.mock(ConnectionIntegrationSettingsGateway.class);
  }

  // Real, so a facility holding a connection, or a task stored for one, does so as every host
  // writer does.
  @Bean
  ConnectionWriteGuard connectionWriteGuard(JdbcTemplate jdbcTemplate) {
    return new JdbcConnectionWriteGuard(jdbcTemplate);
  }

  @Bean
  GuardedConnectionWrites guardedConnectionWrites(
      ConnectionWriteGuard connectionWriteGuard, PlatformTransactionManager transactionManager) {
    return new TransactionalGuardedConnectionWrites(
        connectionWriteGuard, new TransactionTemplate(transactionManager));
  }

  @Bean
  ConnectionFileStorage connectionFileStorage() {
    return Mockito.mock(ConnectionFileStorage.class);
  }

  @Bean
  ConnectionRecordGateway connectionRecordGateway() {
    return org.mockito.Mockito.mock(ConnectionRecordGateway.class);
  }

  @Bean
  ConnectorRestart connectorRestart() {
    return org.mockito.Mockito.mock(ConnectorRestart.class);
  }

  @Bean
  ExtensionSecretEntries extensionSecretEntries() {
    return org.mockito.Mockito.mock(ExtensionSecretEntries.class);
  }

  // Real, because the transaction it owns is what the replace-setup callback test is about.
  @Bean
  CompensatedTransaction compensatedTransaction(
      PlatformTransactionManager transactionManager, DataSourceRepository dataSourceRepository) {
    return new CompensatedTransaction(
        new TransactionTemplate(transactionManager),
        new AmbiguousPersistenceOutcomeHandler(dataSourceRepository));
  }

  @Bean
  ServerUserRepository serverUserRepository(
      IamServerUserRepository repository, UserService userService) {
    return new ServerUserAccessService(repository, userService);
  }

  @Bean
  ServerManager<Server> serverManager(
      DataSourceRepository dataSourceRepository,
      ServerLayerRepository serverLayerRepository,
      ServerUserRepository serverUserRepository,
      UserService userService) {
    return ServerManagersFactory.serverAccessManager(
        dataSourceRepository, serverLayerRepository, serverUserRepository, userService);
  }

  @Bean
  LayersRepository layersRepository(IamLayerRepository repository, EntityManager entityManager) {
    return new LayersService(repository, _ -> Map.of(), entityManager);
  }

  @Bean
  LayerMemberRepository layerMemberRepository(
      IamLayerMembersRepository repository, IamLayerRepository layersRepository) {
    return new LayerMembersService(repository, layersRepository);
  }

  @Bean
  ServerLayerRepository serverLayerRepository(
      IamServerLayerRepository repository, IamLayerRepository layersRepository) {
    return new ServerLayerAccessService(repository, layersRepository);
  }

  @Bean
  LayerManager<Layer, LayerMember> layerManager(
      LayersRepository layersRepository,
      LayerMemberRepository layerMemberRepository,
      ServerLayerRepository serverLayerRepository,
      UserService userService,
      IamGroupMembersRepository groupMembersRepository,
      IamGroupLayerMemberRepository groupLayerRepository,
      IamLayerGroupMembersRepository layerGroupMembersRepository,
      IamLayerGroupLayerRepository layerGroupLayerRepository,
      IamLayerGroupUserGroupRepository layerGroupUserGroupRepository,
      IamLayerGroupRepository iamLayerGroupRepository) {
    return LayerManagersFactory.layerAccessManager(
        layersRepository,
        layerMemberRepository,
        serverLayerRepository,
        userService,
        groupMembersRepository,
        groupLayerRepository,
        layerGroupMembersRepository,
        layerGroupLayerRepository,
        layerGroupUserGroupRepository,
        iamLayerGroupRepository);
  }
}
