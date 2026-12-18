// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.component.general.startup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.opencop.core.api.component.support.MockAuditRecordingConfig;
import com.opencop.core.api.component.support.fixture.ConnectionFixtures;
import com.opencop.core.api.general.business.service.ConnectRoutingTargetResolver;
import com.opencop.core.api.general.business.service.DataSourceAssignmentReconciler;
import com.opencop.core.api.general.business.usecase.connection.DataSourceAuditProjection;
import com.opencop.core.api.general.business.usecase.source.DataSourceAutoStartUsecase;
import com.opencop.core.api.general.ports.gateway.audit.AuditRecorder;
import com.opencop.core.api.general.ports.gateway.media.LayerMediaRepository;
import com.opencop.core.api.general.ports.gateway.media.MediaRepository;
import com.opencop.core.api.general.ports.gateway.repository.DataSourceRepository;
import com.opencop.core.api.general.ports.usecase.connection.byod.ByodReconciliation;
import com.opencop.core.api.general.technical.config.CoreProperties;
import com.opencop.core.api.general.technical.config.DataSourceAutoStartConfig;
import com.opencop.core.api.general.technical.config.DataSourceStartupCoordinator;
import com.opencop.core.api.general.technical.config.GeneralConfig;
import com.opencop.core.api.general.technical.gateway.db.connection.JdbcDataSourceRepository;
import com.opencop.core.api.general.technical.leadership.LeaderStartupWork;
import com.opencop.core.api.iam.ports.usecase.access.layer.LayerManager;
import com.opencop.core.sdk.business.model.iam.access.Layer;
import com.opencop.core.sdk.business.model.iam.access.LayerMember;
import com.opencop.core.sdk.component.database.PostgisTestSupport;
import com.opencop.core.sdk.model.connect.ConnectInstanceInfo;
import com.opencop.core.sdk.model.datasource.RuntimeStatus;
import com.opencop.core.sdk.model.datasource.SocketDataSource;
import com.opencop.core.sdk.ports.gateway.api.ConnectInstanceResolver;
import com.opencop.core.sdk.ports.gateway.api.ConnectWorkerHealthWriter;
import com.opencop.core.sdk.ports.gateway.api.SourceRuntimeObservationReader;
import com.opencop.core.sdk.ports.gateway.blob.BlobClient;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.ports.gateway.connection.NudgePublisher;
import com.opencop.core.sdk.ports.gateway.iam.AccessRepository;
import com.opencop.core.sdk.ports.gateway.mapper.MapperProfileService;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import com.opencop.core.sdk.ports.gateway.socket.ConnectorState;
import com.opencop.core.sdk.technical.gateway.api.PostgresConnectWorkerHealthRepository;
import com.opencop.core.sdk.technical.gateway.api.PostgresSourceRuntimeObservationRepository;
import com.opencop.core.sdk.technical.gateway.cache.EventGeoCacheKeyLayout;
import com.opencop.core.sdk.technical.gateway.cache.redis.RedisEventGeoSourceDirectory;
import com.opencop.core.sdk.technical.gateway.db.iam.LayerRole;
import com.opencop.core.sdk.technical.leadership.LeadershipAutoConfiguration;
import com.opencop.core.sdk.technical.leadership.LeadershipCoordinator;
import com.opencop.core.sdk.technical.leadership.ScriptedLeadership;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import javax.sql.DataSource;
import org.awaitility.Awaitility;
import org.flywaydb.core.Flyway;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.config.ConfigurableListableBeanFactory;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.PlatformTransactionManager;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** Proves the production startup resolver and auto-start wiring against migrated PostgreSQL. */
class ConnectDiscoveryStartupIT {

  private static final String JDBC_USER = "postgres";
  private static final String JDBC_PASSWORD = "postgres";
  private static final String JDBC_DRIVER = "org.postgresql.Driver";

  private EmbeddedPostgres postgres;
  private DataSource dataSource;
  private JdbcTemplate jdbc;
  private NamedParameterJdbcTemplate namedJdbc;
  private ConnectionFixtures connectionFixtures;
  private final List<StartupObservingNamedParameterJdbcTemplate> startupObservers =
      new ArrayList<>();

  @BeforeEach
  void startMigratedPostgres() throws Exception {
    postgres = EmbeddedPostgres.builder().start();
    try (var connection = postgres.getPostgresDatabase().getConnection()) {
      var jdbcUrl = connection.getMetaData().getURL();
      var driverDataSource = new DriverManagerDataSource(jdbcUrl, JDBC_USER, JDBC_PASSWORD);
      driverDataSource.setDriverClassName(JDBC_DRIVER);
      dataSource = driverDataSource;
    }
    jdbc = new JdbcTemplate(dataSource);
    namedJdbc = new NamedParameterJdbcTemplate(dataSource);
    var objectMapper = JsonMapper.builder().findAndAddModules().build();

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
    try (var connection = dataSource.getConnection();
        var statement = connection.createStatement()) {
      statement.execute("ALTER ROLE postgres SET lock_timeout = '500ms'");
      statement.execute("ALTER ROLE postgres SET statement_timeout = '1500ms'");
    }
    var dataSourceRepository = new JdbcDataSourceRepository(namedJdbc, objectMapper);
    connectionFixtures = new ConnectionFixtures(jdbc, dataSourceRepository, objectMapper);
  }

  @AfterEach
  void closePostgres() throws Exception {
    startupObservers.forEach(StartupObservingNamedParameterJdbcTemplate::releaseStartupSnapshot);
    AssertionError childTerminationFailure = null;
    for (var observations : startupObservers) {
      try {
        observations.awaitStartupChildTermination(Duration.ofSeconds(3));
      } catch (AssertionError | RuntimeException failure) {
        if (childTerminationFailure == null) {
          childTerminationFailure = new AssertionError("Core startup child teardown failed");
        }
        childTerminationFailure.addSuppressed(failure);
      }
    }
    try {
      if (postgres != null) {
        postgres.close();
      }
    } catch (IOException | RuntimeException closeFailure) {
      if (childTerminationFailure != null) {
        childTerminationFailure.addSuppressed(closeFailure);
      } else {
        throw closeFailure;
      }
    }
    if (childTerminationFailure != null) {
      throw childTerminationFailure;
    }
  }

  @Test
  void overlappingStartupAndOrdinaryResolution_keepBothWorkersAndPreserveAssignedOwner()
      throws Exception {
    var sourceId = seedEnabledSocket("overlap-source", "connect-b");
    seedRuntimeAndActivity(sourceId, "connect-b");
    var beforeSource = sourceStateSnapshot(sourceId, "connect-b");
    writeHeartbeat("connect-a", "registration-a", 1);
    writeHeartbeat("connect-b", "registration-b", 1);

    var observations = observeStartupQueries();
    observations.holdNextStartupSnapshot();
    var contextRunner = staticContextRunner(observations, 2, 5);
    var executor = namedExecutor("ordinary-batch-resolver");
    var executorTasks = new ArrayList<Future<?>>();
    try {
      contextRunner.run(
          context -> {
            assertThat(context).hasNotFailed();
            var nudges = context.getBean(JdbcTemplate.class);
            assertStartupResolverUsesWorkerHealthWriter(context);

            context.getBean(ApplicationRunner.class).run(new DefaultApplicationArguments());
            assertThat(observations.startupSnapshotCompleted().await(3, TimeUnit.SECONDS)).isTrue();

            var ordinaryFuture =
                executor.submit(
                    () ->
                        context
                            .getBean(ConnectRoutingTargetResolver.class)
                            .batchRoutableInstances());
            executorTasks.add(ordinaryFuture);
            observations.awaitFreshQuery("ordinary-batch-resolver", Duration.ofSeconds(3));
            observations.releaseStartupSnapshot();
            observations.awaitFreshQuery("core-auto-start", Duration.ofSeconds(3));

            writeHeartbeat("connect-a", "registration-a", 2);
            writeHeartbeat("connect-b", "registration-b", 2);

            assertOverlappingResolutionResults(
                context, ordinaryFuture, observations, sourceId, beforeSource);
            verify(nudges).queryForList(anyString(), anyString(), anyString());
            assertLaterOrdinaryReconciliationPreservesAssignedOwner(
                context, observations, executor, executorTasks, sourceId, beforeSource);
          });
    } finally {
      observations.releaseStartupSnapshot();
      terminateExecutor(executor, executorTasks);
    }
  }

  @Test
  void defaultStaticStartup_excludesUnchangedOldWorkerWithoutChangingRuntimeOrActivity()
      throws Exception {
    var sourceId = seedEnabledSocket("default-source", "connect-b");
    seedRuntimeAndActivity(sourceId, "connect-b");
    var beforeSource = sourceStateSnapshot(sourceId, "connect-b");
    writeHeartbeat("connect-a", "registration-a", 1);

    var observations = observeStartupQueries();
    observations.holdNextStartupSnapshot();
    try {
      defaultStaticContextRunner(observations, 2)
          .run(
              context -> {
                assertThat(context).hasNotFailed();
                var nudges = context.getBean(JdbcTemplate.class);
                assertThat(context.getBean(LeadershipCoordinator.class).isLeader()).isTrue();
                assertThat(
                        context
                            .getBean(CoreProperties.class)
                            .getAutoStartEnabledDataSourcesOnStartup()
                            .getExpectedConnectInstances())
                    .isEqualTo(1);

                context.getBean(ApplicationRunner.class).run(new DefaultApplicationArguments());
                assertThat(observations.startupSnapshotCompleted().await(3, TimeUnit.SECONDS))
                    .isTrue();
                writeHeartbeat("connect-b", "registration-b", 1);
                observations.releaseStartupSnapshot();

                awaitAutoStartStatus(
                    context.getBean(DataSourceStartupCoordinator.class),
                    DataSourceStartupCoordinator.AutoStartStatus.COMPLETED);
                assertThat(
                        context
                            .getBean("connectInstanceResolver", ConnectInstanceResolver.class)
                            .getAllInstanceIds())
                    .containsExactly("connect-b");
                assertSourceMetadataUnchanged(
                    sourceId,
                    "connect-b",
                    beforeSource,
                    context.getBean(
                        "sourceRuntimeObservationReader", SourceRuntimeObservationReader.class));
                assertAssignedOwner(
                    context.getBean(DataSourceRepository.class), sourceId, "connect-b");
                verify(nudges).queryForList(anyString(), anyString(), anyString());
              });
    } finally {
      observations.releaseStartupSnapshot();
    }
  }

  @Test
  void contextShutdownWhileSnapshotHeld_joinsProductionStartupChildBeforeDatabaseClose() {
    writeHeartbeat("connect-a", "registration-a", 1);
    var observations = observeStartupQueries();
    observations.holdNextStartupSnapshot();
    try {
      staticContextRunner(observations, 1, 5)
          .run(
              context -> {
                assertThat(context).hasNotFailed();
                context.getBean(ApplicationRunner.class).run(new DefaultApplicationArguments());
                assertThat(observations.startupSnapshotCompleted().await(3, TimeUnit.SECONDS))
                    .isTrue();
              });
    } finally {
      observations.releaseStartupSnapshot();
      observations.awaitStartupChildTermination(Duration.ofSeconds(3));
    }

    observations.assertStartupChildTerminated();
  }

  @Test
  void scriptedFollowerDoesNoDiscoveryThenLateGrantRunsOnceAcrossRegrant() throws Exception {
    writeHeartbeat("connect-a", "registration-a", 1);
    var observations = observeStartupQueries();
    var leadership = new ScriptedLeadership("core");
    try {
      controlledContextRunner(observations, leadership, 0)
          .run(
              context -> {
                assertThat(context).hasNotFailed();
                var resolver =
                    context.getBean("connectInstanceResolver", ConnectInstanceResolver.class);
                var writer = (ConnectWorkerHealthWriter) resolver;
                assertThat(resolver).isInstanceOf(PostgresConnectWorkerHealthRepository.class);

                context.getBean(ApplicationRunner.class).run(new DefaultApplicationArguments());
                assertThat(context.getBean(LeadershipCoordinator.class).isLeader()).isFalse();
                assertThat(observations.startupSnapshotAttempts()).isZero();
                assertThat(resolver.getAllInstanceIds()).containsExactly("connect-a");

                leadership.grantNextTerm();
                awaitAutoStartStatus(
                    context.getBean(DataSourceStartupCoordinator.class),
                    DataSourceStartupCoordinator.AutoStartStatus.COMPLETED);
                assertThat(observations.startupSnapshotAttempts()).isEqualTo(1);
                assertThat(resolver.getAllInstanceIds()).isEmpty();

                writer.writeHeartbeat(
                    UUID.randomUUID(),
                    new ConnectInstanceInfo("connect-b", Instant.now(), 0, "registration-b", 1),
                    Duration.ofMinutes(5));
                leadership.revokeCurrentTerm();
                leadership.grantNextTerm();

                assertThat(observations.startupSnapshotAttempts())
                    .as("boot discovery runs once per process even after a regrant")
                    .isEqualTo(1);
                assertThat(resolver.getAllInstanceIds()).containsExactly("connect-b");
              });
    } finally {
      leadership.destroy();
    }
  }

  @Test
  void revocationDuringConnectWaitAbortsBeforePublicationAndSkipsExpiry() throws Exception {
    var sourceId = seedEnabledSocket("revoked-source", null);
    seedRuntimeAndActivity(sourceId, "connect-a");
    var beforeSource = sourceStateSnapshot(sourceId, "connect-a");
    writeHeartbeat("connect-a", "registration-a", 1);
    var observations = observeStartupQueries();
    var leadership = new ScriptedLeadership("core");
    try {
      controlledContextRunner(observations, leadership, 30)
          .run(
              context -> {
                assertThat(context).hasNotFailed();
                var nudges = context.getBean(JdbcTemplate.class);
                context.getBean(ApplicationRunner.class).run(new DefaultApplicationArguments());

                leadership.grantNextTerm();
                assertThat(observations.startupSnapshotCompleted().await(3, TimeUnit.SECONDS))
                    .isTrue();
                observations.awaitFreshQuery("core-auto-start", Duration.ofSeconds(3));
                leadership.revokeCurrentTerm();

                awaitAutoStartStatus(
                    context.getBean(DataSourceStartupCoordinator.class),
                    DataSourceStartupCoordinator.AutoStartStatus.ABORTED);
                assertThat(
                        context
                            .getBean("connectInstanceResolver", ConnectInstanceResolver.class)
                            .getAllInstanceIds())
                    .containsExactly("connect-a");
                assertThat(
                        jdbc.queryForObject(
                            "SELECT assigned_instance FROM profiles.data_source WHERE id = ?",
                            String.class,
                            sourceId))
                    .isNull();
                assertSourceMetadataUnchanged(
                    sourceId,
                    "connect-a",
                    beforeSource,
                    context.getBean(
                        "sourceRuntimeObservationReader", SourceRuntimeObservationReader.class));
                verify(nudges, never()).queryForList(anyString(), anyString(), anyString());
              });
    } finally {
      leadership.destroy();
    }
  }

  @Test
  void failedRealStartupSnapshotSelectMarksFailedWithoutAssignmentNudgeOrExpiry() throws Exception {
    var sourceId = seedEnabledSocket("failed-source", null);
    seedRuntimeAndActivity(sourceId, "connect-a");
    writeHeartbeat("connect-a", "registration-a", 1);
    var observations = observeStartupQueries();
    var contextRunner = staticContextRunner(observations, 1, 2);
    withStartupSnapshotSelectBlocked(
        () ->
            contextRunner.run(
                context -> {
                  assertThat(context).hasNotFailed();
                  var nudges = context.getBean(JdbcTemplate.class);
                  context.getBean(ApplicationRunner.class).run(new DefaultApplicationArguments());
                  awaitAutoStartStatus(
                      context.getBean(DataSourceStartupCoordinator.class),
                      DataSourceStartupCoordinator.AutoStartStatus.FAILED);

                  assertThat(observations.startupSnapshotAttempts()).isEqualTo(1);
                  assertThat(observations.startupSnapshotSuccesses()).isZero();
                  assertThat(
                          jdbc.queryForObject(
                              "SELECT assigned_instance FROM profiles.data_source WHERE id = ?",
                              String.class,
                              sourceId))
                      .isNull();
                  verify(nudges, never()).queryForList(anyString(), anyString(), anyString());
                }));
    assertThat(
            jdbc.queryForObject(
                """
                SELECT heartbeat_expires_at > now()
                  FROM profiles.connect_worker_run
                 WHERE registration_id = 'registration-a'
                """,
                Boolean.class))
        .isTrue();
    assertThat(
            jdbc.queryForObject(
                "SELECT assigned_instance FROM profiles.data_source WHERE id = ?",
                String.class,
                sourceId))
        .isNull();
  }

  @Test
  void startupAutoStart_whenTwoSourcesHaveNoWorkers_reportsFailedWithoutAssignmentOrNudge()
      throws Exception {
    var sourceIds = seedEnabledSockets("no-worker-source-a", "no-worker-source-b");
    var observations = observeStartupQueries();
    observations.holdNextStartupSnapshot();
    try {
      staticContextRunner(observations, 1, 2)
          .run(
              context -> {
                assertThat(context).hasNotFailed();
                assertThat(context.isActive()).isTrue();
                assertStartupBeansComeFromDataSourceAutoStartConfig(
                    context.getSourceApplicationContext().getBeanFactory());
                var nudges = context.getBean(JdbcTemplate.class);

                context.getBean(ApplicationRunner.class).run(new DefaultApplicationArguments());
                assertThat(observations.startupSnapshotCompleted().await(3, TimeUnit.SECONDS))
                    .isTrue();
                observations.releaseStartupSnapshot();
                observations.awaitFreshQuery("core-auto-start", Duration.ofSeconds(3));
                awaitAutoStartStatus(
                    context.getBean(DataSourceStartupCoordinator.class),
                    DataSourceStartupCoordinator.AutoStartStatus.FAILED);

                var startup = context.getBean(DataSourceStartupCoordinator.class);
                assertThat(startup.isAutoStartResolved()).isTrue();
                assertThat(context.isActive()).isTrue();
                assertThat(observations.startupSnapshotAttempts()).isEqualTo(1);
                assertThat(observations.startupSnapshotSuccesses()).isEqualTo(1);
                assertThat(observations.latestFreshWorkerInfos("core-auto-start")).isEmpty();
                assertAutoStartOutcome(context.getBean(MeterRegistry.class), "failed");
                var repository = context.getBean(DataSourceRepository.class);
                sourceIds.forEach(sourceId -> assertUnassignedOwner(repository, sourceId));
                verify(nudges, never()).queryForList(anyString(), anyString(), anyString());
              });
    } finally {
      observations.releaseStartupSnapshot();
      observations.awaitStartupChildTermination(Duration.ofSeconds(3));
    }
    observations.assertStartupChildTerminated();
  }

  @Test
  void startupAutoStart_whenOneSocketIsIncompatible_reportsPartialAndPersistsValidOwner()
      throws Exception {
    var sourceIds = seedEnabledSockets("partial-valid-source", "partial-invalid-source");
    var validSourceId = sourceIds.getFirst();
    var incompatibleSourceId = sourceIds.get(1);
    connectionFixtures.setSocketTransportAndAccess(incompatibleSourceId, "UDP", "W");
    writeHeartbeat("connect-a", "registration-a", 1);
    var observations = observeStartupQueries();
    observations.holdNextStartupSnapshot();
    try {
      staticContextRunner(observations, 1, 5)
          .run(
              context -> {
                assertThat(context).hasNotFailed();
                assertThat(context.isActive()).isTrue();
                assertStartupBeansComeFromDataSourceAutoStartConfig(
                    context.getSourceApplicationContext().getBeanFactory());
                var nudges = context.getBean(JdbcTemplate.class);

                context.getBean(ApplicationRunner.class).run(new DefaultApplicationArguments());
                assertThat(observations.startupSnapshotCompleted().await(3, TimeUnit.SECONDS))
                    .isTrue();
                observations.releaseStartupSnapshot();
                observations.awaitFreshQuery("core-auto-start", Duration.ofSeconds(3));
                writeHeartbeat("connect-a", "registration-a", 2);
                awaitAutoStartStatus(
                    context.getBean(DataSourceStartupCoordinator.class),
                    DataSourceStartupCoordinator.AutoStartStatus.PARTIAL);

                var startup = context.getBean(DataSourceStartupCoordinator.class);
                assertThat(startup.isAutoStartResolved()).isTrue();
                assertThat(context.isActive()).isTrue();
                assertThat(observations.startupSnapshotAttempts()).isEqualTo(1);
                assertThat(observations.startupSnapshotSuccesses()).isEqualTo(1);
                assertThat(observations.latestFreshWorkerInfos("core-auto-start"))
                    .singleElement()
                    .satisfies(worker -> assertThat(worker.heartbeatSequence()).isEqualTo(2));
                assertAutoStartOutcome(context.getBean(MeterRegistry.class), "partial");
                var repository = context.getBean(DataSourceRepository.class);
                assertAssignedOwner(repository, validSourceId, "connect-a");
                assertUnassignedOwner(repository, incompatibleSourceId);
                verify(nudges).queryForList(anyString(), anyString(), anyString());
              });
    } finally {
      observations.releaseStartupSnapshot();
      observations.awaitStartupChildTermination(Duration.ofSeconds(3));
    }
    observations.assertStartupChildTerminated();
  }

  private UUID seedEnabledSocket(String name, String assignedInstance) {
    var mapperId = UUID.randomUUID();
    connectionFixtures.seedDefaultMapper(mapperId);
    var sourceId = UUID.randomUUID();
    connectionFixtures.persistTcpSource(sourceId, name, mapperId, true, assignedInstance);
    return sourceId;
  }

  private List<UUID> seedEnabledSockets(String... names) {
    var mapperId = UUID.randomUUID();
    connectionFixtures.seedDefaultMapper(mapperId);
    var sourceIds = new ArrayList<UUID>();
    for (var name : names) {
      var sourceId = UUID.randomUUID();
      connectionFixtures.persistTcpSource(sourceId, name, mapperId, true, null);
      sourceIds.add(sourceId);
    }
    return List.copyOf(sourceIds);
  }

  private void seedRuntimeAndActivity(UUID sourceId, String instanceId) {
    var now = Instant.now();
    new PostgresSourceRuntimeObservationRepository(namedJdbc)
        .writeRuntime(
            new RuntimeStatus(
                sourceId,
                ConnectorState.CONNECTED,
                now.minusSeconds(30),
                instanceId,
                now.minusSeconds(300),
                "startup-activity-" + sourceId),
            Duration.ofHours(1));
  }

  private void writeHeartbeat(String instanceId, String registrationId, long heartbeatSequence) {
    new PostgresConnectWorkerHealthRepository(namedJdbc)
        .writeHeartbeat(
            UUID.randomUUID(),
            new ConnectInstanceInfo(
                instanceId, Instant.now(), 0, registrationId, heartbeatSequence),
            Duration.ofMinutes(5));
  }

  private Map<String, Object> runtimeMetadata(UUID sourceId) {
    return jdbc.queryForMap(
        """
        SELECT observed_instance_id, state, last_message_at, connector_started_at,
               observed_at, observation_expires_at, last_message_token
          FROM profiles.source_runtime_observation
         WHERE source_id = ?
        """,
        sourceId);
  }

  private RuntimeStatus runtimeStatus(UUID sourceId, String instanceId) {
    return new PostgresSourceRuntimeObservationRepository(namedJdbc)
        .findFreshForInstance(sourceId, instanceId)
        .orElseThrow();
  }

  private SourceStateSnapshot sourceStateSnapshot(UUID sourceId, String instanceId) {
    return new SourceStateSnapshot(
        runtimeStatus(sourceId, instanceId), runtimeMetadata(sourceId), resourceActivity(sourceId));
  }

  private void assertAssignedOwner(
      DataSourceRepository dataSourceRepository, UUID sourceId, String expectedInstance) {
    var source = (SocketDataSource) dataSourceRepository.findById(sourceId).orElseThrow();
    assertThat(source.assignedInstance()).isEqualTo(expectedInstance);
  }

  private void assertUnassignedOwner(DataSourceRepository dataSourceRepository, UUID sourceId) {
    var source = (SocketDataSource) dataSourceRepository.findById(sourceId).orElseThrow();
    assertThat(source.assignedInstance()).isNull();
  }

  private void assertSourceMetadataUnchanged(
      UUID sourceId,
      String instanceId,
      SourceStateSnapshot before,
      SourceRuntimeObservationReader runtimeReader) {
    assertThat(runtimeReader.findFreshForInstance(sourceId, instanceId)).contains(before.runtime());
    assertThat(runtimeMetadata(sourceId)).isEqualTo(before.runtimeColumns());
    assertThat(resourceActivity(sourceId)).isEqualTo(before.activityColumns());
  }

  private void assertAssignedOwnerAndSourceMetadataUnchanged(
      DataSourceRepository dataSourceRepository,
      SourceRuntimeObservationReader runtimeReader,
      UUID sourceId,
      SourceStateSnapshot before) {
    assertAssignedOwner(dataSourceRepository, sourceId, "connect-b");
    assertSourceMetadataUnchanged(sourceId, "connect-b", before, runtimeReader);
  }

  private void assertObservedConnectWorkersAtHeartbeatSequence(
      StartupObservingNamedParameterJdbcTemplate observations,
      String threadName,
      long expectedSequence) {
    assertThat(observations.latestFreshWorkerInfos(threadName))
        .extracting(ConnectInstanceInfo::instanceId)
        .containsExactly("connect-a", "connect-b");
    assertThat(observations.latestFreshWorkerInfos(threadName))
        .extracting(ConnectInstanceInfo::heartbeatSequence)
        .containsOnly(expectedSequence);
  }

  private void assertOverlappingResolutionResults(
      ApplicationContext context,
      Future<List<ConnectInstanceInfo>> ordinaryFuture,
      StartupObservingNamedParameterJdbcTemplate observations,
      UUID sourceId,
      SourceStateSnapshot beforeSource)
      throws Exception {
    assertThat(ordinaryFuture.get(5, TimeUnit.SECONDS))
        .extracting(info -> info.instanceId())
        .containsExactly("connect-a", "connect-b");
    assertThat(observations.latestFreshWorkerInfos("ordinary-batch-resolver"))
        .extracting(ConnectInstanceInfo::instanceId)
        .containsExactly("connect-a", "connect-b");
    awaitAutoStartStatus(
        context.getBean(DataSourceStartupCoordinator.class),
        DataSourceStartupCoordinator.AutoStartStatus.COMPLETED);
    assertObservedConnectWorkersAtHeartbeatSequence(observations, "core-auto-start", 2);

    var dataSourceRepository = context.getBean(DataSourceRepository.class);
    var runtimeObservationReader =
        context.getBean("sourceRuntimeObservationReader", SourceRuntimeObservationReader.class);
    assertAssignedOwnerAndSourceMetadataUnchanged(
        dataSourceRepository, runtimeObservationReader, sourceId, beforeSource);
  }

  private void assertStartupResolverUsesWorkerHealthWriter(ApplicationContext context) {
    var resolver = context.getBean("connectInstanceResolver", ConnectInstanceResolver.class);
    assertThat(resolver).isInstanceOf(PostgresConnectWorkerHealthRepository.class);
    assertThat((ConnectWorkerHealthWriter) resolver).isSameAs(resolver);
  }

  private void assertLaterOrdinaryReconciliationPreservesAssignedOwner(
      ApplicationContext context,
      StartupObservingNamedParameterJdbcTemplate observations,
      ExecutorService executor,
      List<Future<?>> executorTasks,
      UUID sourceId,
      SourceStateSnapshot beforeSource)
      throws Exception {
    var reconciler = context.getBean(DataSourceAssignmentReconciler.class);
    var dataSourceRepository = context.getBean(DataSourceRepository.class);
    var runtimeReader =
        context.getBean("sourceRuntimeObservationReader", SourceRuntimeObservationReader.class);
    observations.clearFreshQueries();
    var reconciliationFuture = executor.submit(reconciler::reconcileOnce);
    executorTasks.add(reconciliationFuture);
    observations.awaitFreshQuery("ordinary-batch-resolver", Duration.ofSeconds(3));
    writeHeartbeat("connect-a", "registration-a", 3);
    writeHeartbeat("connect-b", "registration-b", 3);

    var reconciliation = reconciliationFuture.get(5, TimeUnit.SECONDS);
    assertThat(reconciliation.reassignedCount()).isZero();
    assertThat(reconciliation.unchangedCount()).isEqualTo(1);
    assertObservedConnectWorkersAtHeartbeatSequence(observations, "ordinary-batch-resolver", 3);
    assertAssignedOwnerAndSourceMetadataUnchanged(
        dataSourceRepository, runtimeReader, sourceId, beforeSource);
  }

  private void withStartupSnapshotSelectBlocked(Runnable startup) throws Exception {
    jdbc.execute("ALTER ROLE postgres SET lock_timeout = '150ms'");
    try (var lockOwner = dataSource.getConnection()) {
      lockOwner.setAutoCommit(false);
      try {
        try (var lockStatement = lockOwner.createStatement()) {
          lockStatement.execute("LOCK TABLE profiles.connect_worker_run IN ACCESS EXCLUSIVE MODE");
        }
        startup.run();
      } finally {
        lockOwner.rollback();
      }
    } finally {
      jdbc.execute("ALTER ROLE postgres RESET lock_timeout");
    }
  }

  private Map<String, Object> resourceActivity(UUID sourceId) {
    return jdbc.queryForMap(
        """
        SELECT last_event_at, updated_at
          FROM activity.resource_activity
         WHERE resource_kind = 'DATA_SOURCE' AND resource_id = ?
        """,
        sourceId);
  }

  private record SourceStateSnapshot(
      RuntimeStatus runtime,
      Map<String, Object> runtimeColumns,
      Map<String, Object> activityColumns) {}

  private StartupObservingNamedParameterJdbcTemplate observeStartupQueries() {
    var observations = new StartupObservingNamedParameterJdbcTemplate(namedJdbc);
    startupObservers.add(observations);
    return observations;
  }

  private ApplicationContextRunner staticContextRunner(
      StartupObservingNamedParameterJdbcTemplate observations,
      int expectedInstances,
      int timeoutSeconds) {
    return baseContextRunner(observations)
        .withConfiguration(AutoConfigurations.of(LeadershipAutoConfiguration.class))
        .withPropertyValues(
            "opencop.leadership.role=core",
            "opencop.leadership.mode=static",
            "opencop.core.auto-start-enabled-data-sources-on-startup.expected-connect-instances="
                + expectedInstances,
            "opencop.core.auto-start-enabled-data-sources-on-startup.connect-ready-timeout-seconds="
                + timeoutSeconds);
  }

  private ApplicationContextRunner defaultStaticContextRunner(
      StartupObservingNamedParameterJdbcTemplate observations, int timeoutSeconds) {
    return baseContextRunner(observations)
        .withConfiguration(AutoConfigurations.of(LeadershipAutoConfiguration.class))
        .withPropertyValues(
            "opencop.leadership.role=core",
            "opencop.core.auto-start-enabled-data-sources-on-startup.connect-ready-timeout-seconds="
                + timeoutSeconds);
  }

  private ApplicationContextRunner controlledContextRunner(
      StartupObservingNamedParameterJdbcTemplate observations,
      ScriptedLeadership leadership,
      int timeoutSeconds) {
    return baseContextRunner(observations)
        .withBean(ScriptedLeadership.class, () -> leadership)
        .withPropertyValues(
            "opencop.core.auto-start-enabled-data-sources-on-startup.connect-ready-timeout-seconds="
                + timeoutSeconds);
  }

  private ApplicationContextRunner baseContextRunner(
      StartupObservingNamedParameterJdbcTemplate observations) {
    return new ApplicationContextRunner()
        .withInitializer(
            context -> {
              context
                  .getEnvironment()
                  .getPropertySources()
                  .remove(StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME);
              context
                  .getEnvironment()
                  .getPropertySources()
                  .remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
            })
        .withBean(DataSource.class, () -> dataSource)
        .withBean(StartupObservingNamedParameterJdbcTemplate.class, () -> observations)
        .withUserConfiguration(
            GeneralConfig.class,
            DataSourceAutoStartConfig.class,
            MockAuditRecordingConfig.class,
            ConnectDiscoveryTestBeans.class);
  }

  private static void assertStartupBeansComeFromDataSourceAutoStartConfig(
      ConfigurableListableBeanFactory beanFactory) {
    var configurationName = "dataSourceAutoStartConfig";
    assertThat(beanFactory.getBeanNamesForType(DataSourceAutoStartConfig.class))
        .containsExactly(configurationName);
    var coordinator = beanFactory.getBeanDefinition("dataSourceStartupCoordinator");
    assertThat(coordinator.getFactoryBeanName()).isEqualTo(configurationName);
    assertThat(coordinator.getFactoryMethodName()).isEqualTo("dataSourceStartupCoordinator");
    var startupWork = beanFactory.getBeanDefinition("leaderStartupWork");
    assertThat(startupWork.getFactoryBeanName()).isEqualTo(configurationName);
    assertThat(startupWork.getFactoryMethodName()).isEqualTo("leaderStartupWork");
  }

  private static void assertAutoStartOutcome(MeterRegistry meters, String expectedOutcome) {
    var autoStartMeters =
        meters.find(LeaderStartupWork.BOOT_WORK_METER).tag("step", "auto_start").meters();
    assertThat(autoStartMeters).hasSize(1);
    assertThat(autoStartMeters.iterator().next().getId().getTags())
        .extracting(tag -> tag.getKey())
        .containsExactlyInAnyOrder("step", "outcome");
    for (var outcome : List.of("completed", "partial", "failed", "skipped", "aborted")) {
      var counter =
          meters
              .find(LeaderStartupWork.BOOT_WORK_METER)
              .tags("step", "auto_start", "outcome", outcome)
              .counter();
      assertThat(counter == null ? 0.0 : counter.count())
          .as("auto_start outcome=%s", outcome)
          .isEqualTo(outcome.equals(expectedOutcome) ? 1.0 : 0.0);
    }
    var byodCompleted =
        meters
            .find(LeaderStartupWork.BOOT_WORK_METER)
            .tags("step", "byod", "outcome", "completed")
            .counter();
    assertThat(byodCompleted).isNotNull();
    assertThat(byodCompleted.count()).isEqualTo(1.0);
  }

  private static void awaitAutoStartStatus(
      DataSourceStartupCoordinator startupCoordinator,
      DataSourceStartupCoordinator.AutoStartStatus expected) {
    Awaitility.await()
        .atMost(Duration.ofSeconds(8))
        .untilAsserted(() -> assertThat(startupCoordinator.autoStartStatus()).isEqualTo(expected));
  }

  private static ExecutorService namedExecutor(String threadName) {
    return Executors.newSingleThreadExecutor(task -> new Thread(task, threadName));
  }

  private static void terminateExecutor(
      ExecutorService executor, List<? extends Future<?>> futures) {
    futures.forEach(future -> future.cancel(true));
    executor.shutdownNow();
    try {
      assertThat(executor.awaitTermination(3, TimeUnit.SECONDS)).isTrue();
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new AssertionError("interrupted while terminating test executor", interrupted);
    }
  }

  @Configuration(proxyBeanMethods = false)
  static class ConnectDiscoveryTestBeans {

    @Bean
    ObjectMapper testObjectMapper() {
      return JsonMapper.builder().findAndAddModules().build();
    }

    @Bean
    DataSourceRepository dataSourceRepository(
        NamedParameterJdbcTemplate jdbc, ObjectMapper objectMapper) {
      return new JdbcDataSourceRepository(jdbc, objectMapper);
    }

    @Bean
    ConnectRoutingTargetResolver connectRoutingTargetResolver(
        @Qualifier("connectInstanceResolver") ConnectInstanceResolver instanceResolver) {
      return new ConnectRoutingTargetResolver(instanceResolver);
    }

    @Bean
    PlatformTransactionManager testTransactionManager(DataSource dataSource) {
      return new DataSourceTransactionManager(dataSource);
    }

    @Bean
    DataSourceAutoStartUsecase dataSourceAutoStartService(
        DataSourceRepository dataSourceRepository,
        NudgePublisher nudgePublisher,
        ConnectRoutingTargetResolver routingTargetResolver,
        AuditRecorder auditRecorder,
        DataSourceAuditProjection projection,
        PlatformTransactionManager transactionManager) {
      return new DataSourceAutoStartUsecase(
          dataSourceRepository,
          nudgePublisher,
          routingTargetResolver,
          auditRecorder,
          projection,
          transactionManager);
    }

    @Bean
    DataSourceAssignmentReconciler dataSourceAssignmentReconciler(
        DataSourceRepository dataSourceRepository,
        ConnectRoutingTargetResolver routingTargetResolver,
        NudgePublisher nudgePublisher) {
      return new DataSourceAssignmentReconciler(
          dataSourceRepository, routingTargetResolver, nudgePublisher);
    }

    @Bean
    ByodReconciliation testByodReconciliation() {
      return mock(ByodReconciliation.class);
    }

    @Bean
    MeterRegistry testMeterRegistry() {
      return new SimpleMeterRegistry();
    }

    // The nudge publisher's one statement runs here, so a test sees whether Connect was nudged.
    @Bean
    JdbcTemplate nudgeJdbcTemplate() {
      return mock(JdbcTemplate.class);
    }

    @Bean
    StringRedisTemplate testStringRedisTemplate() {
      return mock(StringRedisTemplate.class);
    }

    @Bean
    EventGeoCacheKeyLayout testEventGeoCacheKeyLayout() {
      return mock(EventGeoCacheKeyLayout.class);
    }

    @Bean
    RedisEventGeoSourceDirectory testRedisEventGeoSourceDirectory() {
      return mock(RedisEventGeoSourceDirectory.class);
    }

    @Bean
    LayerManager<Layer, LayerMember> testLayerManager() {
      return mock();
    }

    @Bean
    MapperProfileService testMapperProfileService() {
      return mock(MapperProfileService.class);
    }

    @Bean
    AccessRepository<LayerRole> testLayerAccessRepository() {
      return mock();
    }

    @Bean
    MessageBrokerProducer<byte[]> testMessageBrokerProducer() {
      return mock();
    }

    @Bean
    MediaStore testMediaStore() {
      return mock(MediaStore.class);
    }

    @Bean
    BlobClient testBlobClient() {
      return mock(BlobClient.class);
    }

    @Bean
    MediaRepository testMediaRepository() {
      return mock(MediaRepository.class);
    }

    @Bean
    LayerMediaRepository testLayerMediaRepository() {
      return mock(LayerMediaRepository.class);
    }
  }

  private record FreshQuery(String sql, String threadName) {}

  @NullMarked
  static final class StartupObservingNamedParameterJdbcTemplate extends NamedParameterJdbcTemplate {

    private final AtomicInteger startupSnapshotAttempts = new AtomicInteger();
    private final AtomicInteger startupSnapshotSuccesses = new AtomicInteger();
    private final BlockingQueue<FreshQuery> freshQueries = new LinkedBlockingQueue<>();
    private final Map<String, List<ConnectInstanceInfo>> latestFreshWorkerInfos =
        new ConcurrentHashMap<>();
    private final AtomicReference<@Nullable Thread> startupChildThread = new AtomicReference<>();
    private volatile CountDownLatch snapshotCompleted = new CountDownLatch(0);
    private volatile CountDownLatch releaseSnapshot = new CountDownLatch(0);

    StartupObservingNamedParameterJdbcTemplate(NamedParameterJdbcTemplate delegate) {
      super(delegate.getJdbcOperations());
    }

    void holdNextStartupSnapshot() {
      snapshotCompleted = new CountDownLatch(1);
      releaseSnapshot = new CountDownLatch(1);
    }

    CountDownLatch startupSnapshotCompleted() {
      return snapshotCompleted;
    }

    int startupSnapshotAttempts() {
      return startupSnapshotAttempts.get();
    }

    int startupSnapshotSuccesses() {
      return startupSnapshotSuccesses.get();
    }

    void releaseStartupSnapshot() {
      releaseSnapshot.countDown();
    }

    void assertStartupChildTerminated() {
      var child = startupChildThread.get();
      if (child == null) {
        throw new AssertionError("the production startup snapshot did not expose its child thread");
      }
      assertThat(child.getName()).isEqualTo("core-auto-start");
      assertThat(child.isAlive()).isFalse();
    }

    void awaitStartupChildTermination(Duration timeout) {
      var child = startupChildThread.get();
      if (child == null) {
        return;
      }
      boolean stoppedAfterContextClose;
      try {
        child.join(timeout.toMillis());
        stoppedAfterContextClose = !child.isAlive();
        if (!stoppedAfterContextClose) {
          child.interrupt();
          child.join(timeout.toMillis());
        }
      } catch (InterruptedException interrupted) {
        Thread.currentThread().interrupt();
        throw new AssertionError("interrupted while joining Core startup child", interrupted);
      }
      assertThat(child.isAlive())
          .as("production core-auto-start child terminates before EmbeddedPostgres closes")
          .isFalse();
      assertThat(stoppedAfterContextClose)
          .as("context shutdown releases its production startup child within the bound")
          .isTrue();
    }

    void awaitFreshQuery(String threadName, Duration timeout) throws InterruptedException {
      var deadline = System.nanoTime() + timeout.toNanos();
      while (System.nanoTime() < deadline) {
        var remaining = deadline - System.nanoTime();
        var observation = freshQueries.poll(remaining, TimeUnit.NANOSECONDS);
        assertThat(observation).as("fresh worker query from %s", threadName).isNotNull();
        if (observation.threadName().equals(threadName)) {
          return;
        }
      }
      throw new AssertionError("timed out waiting for fresh worker query from " + threadName);
    }

    void clearFreshQueries() {
      freshQueries.clear();
    }

    List<ConnectInstanceInfo> latestFreshWorkerInfos(String threadName) {
      return latestFreshWorkerInfos.getOrDefault(threadName, List.of());
    }

    @Override
    public <T> List<T> query(String sql, RowMapper<T> rowMapper) {
      if (isStartupSnapshot(sql)) {
        startupSnapshotAttempts.incrementAndGet();
        startupChildThread.set(Thread.currentThread());
        var rows = super.query(sql, rowMapper);
        startupSnapshotSuccesses.incrementAndGet();
        snapshotCompleted.countDown();
        awaitSnapshotRelease();
        return rows;
      }
      var rows = super.query(sql, rowMapper);
      if (isFreshWorkerQuery(sql)) {
        var threadName = Thread.currentThread().getName();
        latestFreshWorkerInfos.put(
            threadName, ((List<?>) rows).stream().map(ConnectInstanceInfo.class::cast).toList());
        freshQueries.add(new FreshQuery(sql, threadName));
      }
      return rows;
    }

    private void awaitSnapshotRelease() {
      try {
        if (!releaseSnapshot.await(5, TimeUnit.SECONDS)) {
          throw new AssertionError("timed out waiting to release startup snapshot barrier");
        }
      } catch (InterruptedException interrupted) {
        Thread.currentThread().interrupt();
        throw new IllegalStateException("interrupted at startup snapshot barrier", interrupted);
      }
    }

    private static boolean isStartupSnapshot(String sql) {
      return sql.contains("FROM profiles.connect_worker_run")
          && !sql.contains("DISTINCT ON (instance_id)");
    }

    private static boolean isFreshWorkerQuery(String sql) {
      return sql.contains("FROM profiles.connect_worker_run")
          && sql.contains("DISTINCT ON (instance_id)");
    }
  }
}
