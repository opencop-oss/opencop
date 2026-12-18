// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.component.general.startup;

import com.opencop.core.api.component.support.CoreComponentTestDatabaseConfig;
import com.opencop.core.api.general.ports.usecase.connection.byod.ByodReconciliation;
import com.opencop.core.api.general.ports.usecase.source.DataSourceAutoStart;
import com.opencop.core.api.general.technical.config.DataSourceAutoStartConfig;
import com.opencop.core.api.general.technical.config.IntegrationCatalogConfiguration;
import com.opencop.core.api.general.technical.config.PluginMapperRegistrationConfiguration;
import com.opencop.core.api.general.technical.gateway.db.integrationcatalog.IntegrationConnectionSchemaEntity;
import com.opencop.core.api.general.technical.gateway.db.integrationcatalog.IntegrationConnectionSchemaJpaRepository;
import com.opencop.core.api.general.technical.gateway.db.integrationcatalog.IntegrationIdentityEntity;
import com.opencop.core.api.general.technical.gateway.db.integrationcatalog.IntegrationIdentityJpaRepository;
import com.opencop.core.api.general.technical.gateway.db.integrationcatalog.JpaIntegrationCatalogGateway;
import com.opencop.core.api.general.technical.gateway.db.profile.JpaMapperCatalogGateway;
import com.opencop.core.api.general.technical.gateway.db.profile.MapperCatalogEntryEntity;
import com.opencop.core.api.general.technical.gateway.db.profile.MapperIdentityEntity;
import com.opencop.core.sdk.business.model.integration.mapping.egress.EgressMapperContributions;
import com.opencop.core.sdk.business.model.integration.mapping.ingress.IngressMapperContributions;
import com.opencop.core.sdk.business.model.integration.mapping.ingress.IntegrationIngressMappers;
import com.opencop.core.sdk.business.usecase.integration.mapping.ingress.IngressMapperAdmissionUsecase;
import com.opencop.core.sdk.integration.builtin.business.model.NativeConnectionSchema;
import com.opencop.core.sdk.integration.builtin.business.model.NativeIntegration;
import com.opencop.core.sdk.ports.gateway.api.ConnectInstanceResolver;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.PayloadIngressMapper;
import com.opencop.core.sdk.technical.gateway.profile.MapperProfileRepository;
import com.opencop.core.sdk.technical.leadership.ScriptedLeadership;
import com.opencop.core.sdk.technical.mapper.MappingProperties;
import com.opencop.core.sdk.testing.integration.connection.behavior.TestConnectionSchema;
import com.opencop.core.sdk.testing.integration.connection.behavior.TestConnectionSchema.TestIntegration;
import java.util.List;
import java.util.UUID;
import org.geojson.Feature;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;

/** Small application that imports Core's two real ordered preparation configurations. */
@SpringBootConfiguration
@EnableAutoConfiguration
@EntityScan(
    basePackageClasses = {
      MapperCatalogEntryEntity.class,
      MapperIdentityEntity.class,
      IntegrationConnectionSchemaEntity.class,
      IntegrationIdentityEntity.class
    })
@EnableJpaRepositories(
    basePackageClasses = {
      IntegrationConnectionSchemaJpaRepository.class,
      IntegrationIdentityJpaRepository.class
    })
@Import({
  CoreComponentTestDatabaseConfig.class,
  MapperProfileRepository.class,
  JpaMapperCatalogGateway.class,
  JpaIntegrationCatalogGateway.class,
  IntegrationCatalogConfiguration.class,
  PluginMapperRegistrationConfiguration.class,
  DataSourceAutoStartConfig.class,
  StartupTestBeans.class
})
class CorePreparationStartupTestApplication {}

@Configuration(proxyBeanMethods = false)
class StartupTestBeans {

  static final UUID CONTRIBUTED_MAPPER_ID = UUID.fromString("a4cc8087-5b30-4a03-9898-100000000001");

  @Bean
  TestIntegration startupTestIntegration() {
    return new TestIntegration(
        UUID.fromString("a4cc8087-5b30-4a03-9898-100000000002"),
        "Startup test integration",
        "Real catalog registration fixture");
  }

  @Bean
  NativeIntegration nativeIntegration() {
    return new NativeIntegration();
  }

  @Bean
  TestConnectionSchema startupTestSchema(TestIntegration integration) {
    return new TestConnectionSchema(
        integration.id(), 1, integration.name(), integration.description());
  }

  @Bean
  NativeConnectionSchema nativeConnectionSchema(NativeIntegration integration) {
    return new NativeConnectionSchema(integration);
  }

  @Bean
  IngressMapperContributions startupIngressMapperContributions(TestIntegration integration) {
    var mapper = new StartupMapper();
    return new IngressMapperAdmissionUsecase()
        .admit(List.of(new IntegrationIngressMappers(integration, List.of(mapper))))
        .contributions();
  }

  @Bean
  EgressMapperContributions startupEgressMapperContributions() {
    return EgressMapperContributions.of(List.of());
  }

  @Bean
  ScriptedLeadership scriptedCoreLeadership(StartupHarness harness) {
    return harness.leadership();
  }

  @Bean
  ByodReconciliation startupByodReconciliation(StartupHarness harness) {
    return harness.byodReconciliation();
  }

  @Bean
  ConnectInstanceResolver startupConnectInstanceResolver(StartupHarness harness) {
    return harness.connectInstanceResolver();
  }

  @Bean
  DataSourceAutoStart startupDataSourceAutoStart(StartupHarness harness) {
    return harness.dataSourceAutoStart();
  }

  private record StartupMapper() implements PayloadIngressMapper<Feature> {

    @Override
    public UUID id() {
      return CONTRIBUTED_MAPPER_ID;
    }

    @Override
    public String name() {
      return "Startup test mapper";
    }

    @Override
    public String description() {
      return "Mapper contribution used by the production startup registrar";
    }

    @Override
    public int version() {
      return 3;
    }

    @Override
    public List<Feature> map(UUID id, MappingProperties properties, byte[] input) {
      return List.of();
    }
  }
}
