// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.component.general.startup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import com.opencop.core.api.component.support.MockAuditRecordingConfig;
import com.opencop.core.api.component.support.fixture.ConnectionFixtures;
import com.opencop.core.api.general.business.service.AmbiguousPersistenceOutcomeHandler;
import com.opencop.core.api.general.business.service.SelectedMapperLock;
import com.opencop.core.api.general.business.usecase.connection.byod.ByodReconciliationUsecase;
import com.opencop.core.api.general.business.usecase.connection.integration.ConnectionIntegrationSelection;
import com.opencop.core.api.general.ports.gateway.integrationcatalog.IntegrationCatalogGateway;
import com.opencop.core.api.general.ports.gateway.kafka.KafkaProvisioningService;
import com.opencop.core.api.general.ports.gateway.repository.DataSourceRepository;
import com.opencop.core.api.general.ports.usecase.connection.byod.ByodReconciliation;
import com.opencop.core.api.general.ports.usecase.connection.permissions.CreateSourcePermissions;
import com.opencop.core.api.general.technical.config.broker.ByodConfig;
import com.opencop.core.api.general.technical.gateway.db.connection.JdbcDataSourceRepository;
import com.opencop.core.api.general.technical.gateway.kafka.ByodSourcePublisher;
import com.opencop.core.api.general.technical.observability.byod.MicrometerByodReconciliationObservation;
import com.opencop.core.sdk.component.database.PostgisTestSupport;
import com.opencop.core.sdk.model.datasource.ByodSourceState;
import com.opencop.core.sdk.model.datasource.DataSource;
import com.opencop.core.sdk.model.datasource.KafkaDataSource;
import com.opencop.core.sdk.technical.gateway.broker.kafka.properties.LocalProviderProperties;
import com.opencop.core.sdk.technical.gateway.broker.kafka.properties.ProviderConfig;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** Exercises production BYOD wiring and repository reads across controlled SQL state changes. */
class ByodReconciliationObservationIT {

  private static final String JDBC_USER = "postgres";
  private static final String JDBC_PASSWORD = "postgres";
  private static final String JDBC_DRIVER = "org.postgresql.Driver";
  private static final String METER_NAME = "opencop_byod_reconciliation_state_checks_total";

  private static final UUID MAPPER_ID = UUID.fromString("cb719419-70d7-4352-9ca1-e94ecae82df8");
  private static final UUID ENABLED_CONTROL =
      UUID.fromString("42a14c39-876e-4cb9-8b49-45a8f4dad95a");
  private static final UUID ENABLED_OVERLAP =
      UUID.fromString("5e1b25fd-6b11-4b95-a1a7-7a9cfe2ecad2");
  private static final UUID DISABLED_CONTROL =
      UUID.fromString("69a0a7c7-f7a4-4397-92b5-f0c77c8409a2");
  private static final UUID DISABLED_OVERLAP =
      UUID.fromString("074ea49d-568b-4d20-a12a-7e1570a9c137");

  private EmbeddedPostgres postgres;
  private javax.sql.DataSource dataSource;
  private JdbcTemplate jdbc;

  @BeforeEach
  void startIsolatedMigratedDatabase() throws Exception {
    postgres = EmbeddedPostgres.builder().start();
    try (var connection = postgres.getPostgresDatabase().getConnection()) {
      var jdbcUrl = connection.getMetaData().getURL();
      var driverDataSource = new DriverManagerDataSource(jdbcUrl, JDBC_USER, JDBC_PASSWORD);
      driverDataSource.setDriverClassName(JDBC_DRIVER);
      dataSource = driverDataSource;
    }
    jdbc = new JdbcTemplate(dataSource);

    Flyway.configure()
        .dataSource(dataSource)
        .baselineOnMigrate(true)
        .locations("classpath:db/migration")
        .placeholders(
            Map.of(
                "postgisExtensionSql", "SELECT 1;",
                "geoFeaturesGeomType", "text NOT NULL",
                "geoFeaturesGeomIndexSql",
                    "CREATE INDEX geofeatures_geom_idx ON geo.features (geom);",
                "geoFeaturesHistoryChunkIndexSql",
                    "CREATE INDEX geofeatures_history_chunk_idx ON geo.features"
                        + " (source, COALESCE(start_at, created_at), object_id, id);"))
        .load()
        .migrate();
    PostgisTestSupport.createCompatibilityFunctions(dataSource);

    try (var connection = postgres.getPostgresDatabase().getConnection();
        var statement = connection.createStatement()) {
      statement.execute("ALTER ROLE postgres SET lock_timeout = '500ms'");
      statement.execute("ALTER ROLE postgres SET statement_timeout = '1500ms'");
    }
  }

  @AfterEach
  void closeDatabase() throws Exception {
    if (postgres != null) {
      postgres.close();
    }
  }

  @Test
  void productionConfiguration_observesPersistedOverlapAfterPreservingCapturedEffects() {
    var registry = new SimpleMeterRegistry();
    var effects = new RecordingEffects();
    var objectMapper = JsonMapper.builder().findAndAddModules().build();
    var inputs = new TestInputs(dataSource, registry, effects, objectMapper);

    try (var context = productionContext(inputs)) {
      context.refresh();
      var repository = context.getBean(DataSourceRepository.class);
      assertProductionWiring(context, repository);
      var snapshots = seedSourcesAndCaptureSnapshots(repository, objectMapper);
      effects.afterPublish(state -> updateDesiredStateAfterPublish(repository, state));

      context.getBean(ByodReconciliation.class).reconcile();
      assertCapturedEffects(effects, snapshots);
      assertPersistedDesiredState(repository);
      assertRecordedMetrics(registry);
    }
  }

  private void assertProductionWiring(
      AnnotationConfigApplicationContext context, DataSourceRepository repository) {
    assertThat(repository).isInstanceOf(JdbcDataSourceRepository.class);
    assertThat(context.getBean(ByodReconciliation.class))
        .isInstanceOf(ByodReconciliationUsecase.class);
    assertThat(context.getBean("byodReconciliationObservation"))
        .isInstanceOf(MicrometerByodReconciliationObservation.class);
    assertByodBeansComeFromProductionConfiguration(context);
  }

  private Map<UUID, KafkaDataSource> seedSourcesAndCaptureSnapshots(
      DataSourceRepository repository, ObjectMapper objectMapper) {
    var fixtures = new ConnectionFixtures(jdbc, repository, objectMapper);
    fixtures.seedDefaultMapper(MAPPER_ID);
    fixtures.persistKafkaSource(ENABLED_CONTROL, "enabled-control", MAPPER_ID, true);
    fixtures.persistKafkaSource(ENABLED_OVERLAP, "enabled-overlap", MAPPER_ID, true);
    fixtures.persistKafkaSource(DISABLED_CONTROL, "disabled-control", MAPPER_ID, false);
    fixtures.persistKafkaSource(DISABLED_OVERLAP, "disabled-overlap", MAPPER_ID, false);
    jdbc.update(
        "UPDATE profiles.data_source SET connection_spec = "
            + "jsonb_set(connection_spec, '{brokerProvider}', '\"LOCAL\"'::jsonb) "
            + "WHERE id IN (?, ?, ?, ?)",
        ENABLED_CONTROL,
        ENABLED_OVERLAP,
        DISABLED_CONTROL,
        DISABLED_OVERLAP);

    var snapshots = new HashMap<UUID, KafkaDataSource>();
    for (var id : sourceIds()) {
      snapshots.put(id, kafkaSource(repository.findById(id).orElseThrow()));
    }
    return snapshots;
  }

  private static void updateDesiredStateAfterPublish(
      DataSourceRepository repository, ByodSourceState state) {
    if (state.sourceId().equals(ENABLED_OVERLAP)) {
      repository.setEnabled(ENABLED_OVERLAP, false, null);
    } else if (state.sourceId().equals(DISABLED_OVERLAP)) {
      repository.setEnabled(DISABLED_OVERLAP, true, null);
    }
  }

  private static void assertCapturedEffects(
      RecordingEffects effects, Map<UUID, KafkaDataSource> snapshots) {
    verify(effects.publisher(), times(4)).publish(any());
    verify(effects.provisioning(), times(2)).removeWriteAcl(anyString(), anyString());
    assertThat(effects.publishedStates()).hasSize(4);
    var statesBySource = new HashMap<UUID, ByodSourceState>();
    effects.publishedStates().forEach(state -> statesBySource.put(state.sourceId(), state));
    assertThat(statesBySource).containsExactlyInAnyOrderEntriesOf(expectedPublications(snapshots));
    assertEffectOrder(effects.events(), snapshots);
    assertThat(effects.aclRemovals())
        .containsExactlyInAnyOrder(
            new AclRemoval(
                snapshots.get(DISABLED_CONTROL).username(),
                snapshots.get(DISABLED_CONTROL).topicName()),
            new AclRemoval(
                snapshots.get(DISABLED_OVERLAP).username(),
                snapshots.get(DISABLED_OVERLAP).topicName()));
  }

  private static void assertEffectOrder(List<String> events, Map<UUID, KafkaDataSource> snapshots) {
    assertThat(events.stream().filter(event -> event.endsWith(":STARTED"))).hasSize(2);
    assertThat(events.stream().filter(event -> event.startsWith("acl:"))).hasSize(2);
    var lastStartedIndex =
        events.stream()
            .filter(event -> event.endsWith(":STARTED"))
            .mapToInt(events::indexOf)
            .max()
            .orElseThrow();
    var firstAclIndex =
        events.stream()
            .filter(event -> event.startsWith("acl:"))
            .mapToInt(events::indexOf)
            .min()
            .orElseThrow();
    assertThat(lastStartedIndex).isLessThan(firstAclIndex);
    assertDisabledAclBeforeStopped(events, snapshots, DISABLED_CONTROL);
    assertDisabledAclBeforeStopped(events, snapshots, DISABLED_OVERLAP);
  }

  private static void assertDisabledAclBeforeStopped(
      List<String> events, Map<UUID, KafkaDataSource> snapshots, UUID sourceId) {
    var snapshot = snapshots.get(sourceId);
    assertThat(events.indexOf("acl:" + snapshot.username() + ":" + snapshot.topicName()))
        .isLessThan(events.indexOf("publish:" + sourceId + ":STOPPED"));
  }

  private static void assertPersistedDesiredState(DataSourceRepository repository) {
    assertThat(currentEnabled(repository, ENABLED_CONTROL)).isTrue();
    assertThat(currentEnabled(repository, ENABLED_OVERLAP)).isFalse();
    assertThat(currentEnabled(repository, DISABLED_CONTROL)).isFalse();
    assertThat(currentEnabled(repository, DISABLED_OVERLAP)).isTrue();
  }

  private static void assertRecordedMetrics(MeterRegistry registry) {
    assertThat(counter(registry, "unchanged")).isEqualTo(2.0);
    assertThat(counter(registry, "changed")).isEqualTo(2.0);
    assertThat(counter(registry, "missing")).isZero();
    assertThat(counter(registry, "check_failed")).isZero();
    assertThat(
            counter(registry, "unchanged")
                + counter(registry, "changed")
                + counter(registry, "missing")
                + counter(registry, "check_failed"))
        .isEqualTo(4.0);
    var meters =
        registry.getMeters().stream()
            .filter(meter -> meter.getId().getName().equals(METER_NAME))
            .toList();
    assertThat(meters).hasSize(2);
    assertThat(meters)
        .allSatisfy(
            meter ->
                assertThat(meter.getId().getTags())
                    .extracting(tag -> tag.getKey())
                    .containsExactly("result"));
  }

  private AnnotationConfigApplicationContext productionContext(TestInputs inputs) {
    var context = new AnnotationConfigApplicationContext();
    context.getDefaultListableBeanFactory().setAllowBeanDefinitionOverriding(true);
    context.getBeanFactory().registerSingleton("byodTestInputs", inputs);
    context.register(
        ByodConfig.class, MockAuditRecordingConfig.class, ByodObservationTestConfiguration.class);
    return context;
  }

  private static void assertByodBeansComeFromProductionConfiguration(
      AnnotationConfigApplicationContext context) {
    var beanFactory = context.getDefaultListableBeanFactory();
    var observation = beanFactory.getBeanDefinition("byodReconciliationObservation");
    assertThat(observation.getFactoryBeanName()).isEqualTo("byodConfig");
    assertThat(observation.getFactoryMethodName()).isEqualTo("byodReconciliationObservation");
    var reconciliation = beanFactory.getBeanDefinition("byodReconciliationService");
    assertThat(reconciliation.getFactoryBeanName()).isEqualTo("byodConfig");
    assertThat(reconciliation.getFactoryMethodName()).isEqualTo("byodReconciliationService");
  }

  private static Map<UUID, ByodSourceState> expectedPublications(
      Map<UUID, KafkaDataSource> snapshots) {
    var expected = new HashMap<UUID, ByodSourceState>();
    snapshots.forEach(
        (id, snapshot) ->
            expected.put(
                id,
                new ByodSourceState(
                    id,
                    snapshot.topicName(),
                    snapshot.username(),
                    snapshot.enabled()
                        ? ByodSourceState.Status.STARTED
                        : ByodSourceState.Status.STOPPED,
                    snapshot.updatedAt(),
                    ByodSourceState.CURRENT_VERSION)));
    return expected;
  }

  private static List<UUID> sourceIds() {
    return List.of(ENABLED_CONTROL, ENABLED_OVERLAP, DISABLED_CONTROL, DISABLED_OVERLAP);
  }

  private static KafkaDataSource kafkaSource(DataSource dataSource) {
    assertThat(dataSource).isInstanceOf(KafkaDataSource.class);
    return (KafkaDataSource) dataSource;
  }

  private static boolean currentEnabled(DataSourceRepository repository, UUID id) {
    return kafkaSource(repository.findById(id).orElseThrow()).enabled();
  }

  private static double counter(MeterRegistry registry, String result) {
    var counter = registry.find(METER_NAME).tag("result", result).counter();
    return counter == null ? 0 : counter.count();
  }

  private record AclRemoval(String username, String topicName) {}

  private static final class RecordingEffects {

    private final List<String> events = new ArrayList<>();
    private final List<ByodSourceState> publishedStates = new ArrayList<>();
    private final List<AclRemoval> aclRemovals = new ArrayList<>();
    private final ByodSourcePublisher publisher = mock(ByodSourcePublisher.class);
    private final KafkaProvisioningService provisioning = mock(KafkaProvisioningService.class);
    private Consumer<ByodSourceState> afterPublish = ignored -> {};

    private RecordingEffects() {
      doAnswer(
              invocation -> {
                var state = invocation.getArgument(0, ByodSourceState.class);
                publishedStates.add(state);
                events.add("publish:" + state.sourceId() + ":" + state.status());
                afterPublish.accept(state);
                return null;
              })
          .when(publisher)
          .publish(any());
      doAnswer(
              invocation -> {
                var username = invocation.getArgument(0, String.class);
                var topicName = invocation.getArgument(1, String.class);
                aclRemovals.add(new AclRemoval(username, topicName));
                events.add("acl:" + username + ":" + topicName);
                return null;
              })
          .when(provisioning)
          .removeWriteAcl(anyString(), anyString());
    }

    private void afterPublish(Consumer<ByodSourceState> callback) {
      afterPublish = callback;
    }

    private List<String> events() {
      return events;
    }

    private List<ByodSourceState> publishedStates() {
      return publishedStates;
    }

    private List<AclRemoval> aclRemovals() {
      return aclRemovals;
    }

    private ByodSourcePublisher publisher() {
      return publisher;
    }

    private KafkaProvisioningService provisioning() {
      return provisioning;
    }
  }

  private record TestInputs(
      javax.sql.DataSource dataSource,
      SimpleMeterRegistry registry,
      RecordingEffects effects,
      ObjectMapper objectMapper) {}

  @Configuration(proxyBeanMethods = false)
  static class ByodObservationTestConfiguration {

    @Bean
    javax.sql.DataSource dataSource(TestInputs inputs) {
      return inputs.dataSource();
    }

    @Bean
    ObjectMapper objectMapper(TestInputs inputs) {
      return inputs.objectMapper();
    }

    @Bean
    JdbcTemplate jdbcTemplate(javax.sql.DataSource dataSource) {
      return new JdbcTemplate(dataSource);
    }

    @Bean
    DataSourceRepository dataSourceRepository(
        javax.sql.DataSource dataSource, ObjectMapper objectMapper) {
      return new JdbcDataSourceRepository(new NamedParameterJdbcTemplate(dataSource), objectMapper);
    }

    @Bean
    MeterRegistry meterRegistry(TestInputs inputs) {
      return inputs.registry();
    }

    @Bean
    ProviderConfig providerConfig() {
      return new LocalProviderProperties("localhost:9092", "localhost:9092", 1_048_576, 1);
    }

    @Bean
    ByodSourcePublisher byodSourcePublisher(TestInputs inputs) {
      return inputs.effects().publisher();
    }

    @Bean
    KafkaProvisioningService kafkaProvisioningService(TestInputs inputs) {
      return inputs.effects().provisioning();
    }

    @Bean
    ConnectionIntegrationSelection connectionIntegrationSelection() {
      return mock(ConnectionIntegrationSelection.class);
    }

    @Bean
    CreateSourcePermissions createSourcePermissions() {
      return mock(CreateSourcePermissions.class);
    }

    @Bean
    IntegrationCatalogGateway integrationCatalogGateway() {
      return mock(IntegrationCatalogGateway.class);
    }

    @Bean
    SelectedMapperLock selectedMapperLock() {
      return mock(SelectedMapperLock.class);
    }

    @Bean
    AmbiguousPersistenceOutcomeHandler ambiguousPersistenceOutcomeHandler() {
      return mock(AmbiguousPersistenceOutcomeHandler.class);
    }
  }
}
