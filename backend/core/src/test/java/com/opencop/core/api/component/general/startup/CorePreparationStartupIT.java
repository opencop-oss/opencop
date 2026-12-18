// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.component.general.startup;

import static com.opencop.core.api.component.general.startup.StartupTestBeans.CONTRIBUTED_MAPPER_ID;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.opencop.core.api.component.support.FullyQualifiedConfigurationContextInitializer;
import com.opencop.core.api.general.ports.usecase.connection.byod.ByodReconciliation;
import com.opencop.core.api.general.ports.usecase.source.AutoStartResult;
import com.opencop.core.api.general.ports.usecase.source.DataSourceAutoStart;
import com.opencop.core.api.general.technical.startup.IntegrationCatalogSynchronizer;
import com.opencop.core.api.general.technical.startup.PluginMapperRegistrar;
import com.opencop.core.sdk.component.database.PostgisTestSupport;
import com.opencop.core.sdk.integration.builtin.business.model.NativeIntegration;
import com.opencop.core.sdk.model.connect.ConnectInstanceInfo;
import com.opencop.core.sdk.ports.gateway.api.ConnectInstanceResolver;
import com.opencop.core.sdk.technical.leadership.ScriptedLeadership;
import com.opencop.core.sdk.testing.integration.connection.behavior.TestConnectionSchema.TestIntegration;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import javax.sql.DataSource;
import org.awaitility.Awaitility;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.aop.support.AopUtils;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.boot.context.event.ApplicationStartedEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.AnnotationAwareOrderComparator;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/** Proves real Core preparation runners gate leader work and Boot readiness. */
class CorePreparationStartupIT {

  private static final String JDBC_USER = "postgres";
  private static final String JDBC_PASSWORD = "postgres";
  private static final String JDBC_DRIVER = "org.postgresql.Driver";
  private static final String CONNECTION_INIT_SQL =
      "SELECT set_config('lock_timeout','30s',false),"
          + "set_config('statement_timeout','60s',false)";
  // The mapper-reconciliation advisory lock keys (ASCII "OCOP", lock 1), pinned here rather than
  // read from the adapter, so a changed production key fails this test.
  private static final int MAPPER_LOCK_NAMESPACE = 0x4F434F50;
  private static final int MAPPER_LOCK_ID = 1;

  private EmbeddedPostgres postgres;
  private DataSource dataSource;
  private JdbcTemplate jdbc;
  private String jdbcUrl;
  private final List<ConfigurableApplicationContext> contexts = new ArrayList<>();

  @BeforeEach
  void startIsolatedMigratedDatabase() throws Exception {
    postgres = EmbeddedPostgres.builder().start();
    try (var connection = postgres.getPostgresDatabase().getConnection();
        var statement = connection.createStatement()) {
      jdbcUrl = connection.getMetaData().getURL();
      statement.execute("ALTER ROLE postgres SET lock_timeout = '30s'");
      statement.execute("ALTER ROLE postgres SET statement_timeout = '60s'");
    }
    var driverDataSource = new DriverManagerDataSource(jdbcUrl, JDBC_USER, JDBC_PASSWORD);
    driverDataSource.setDriverClassName(JDBC_DRIVER);
    dataSource = driverDataSource;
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
  }

  @AfterEach
  void closeContextsAndDatabase() throws Exception {
    for (var context : contexts) {
      context.close();
    }
    if (postgres != null) {
      postgres.close();
    }
  }

  @Test
  void startup_withoutLeadershipGrant_runsOrderedPreparationAndReachesReadyWithoutLeaderEffects() {
    var harness = new StartupHarness();
    var context = startApplication(harness, false, true);

    assertThat(harness.readyEvents()).isEqualTo(1);
    assertThat(harness.byodCalls()).isZero();
    assertThat(harness.startupDiscoveryCalls()).isZero();
    assertThat(harness.autoStartCalls()).isZero();
    assertProductionPreparationRunnerBeansAndOrders(context);
    assertThat(mapperRowCount()).isEqualTo(1);
    assertThat(integrationRowCount(context.getBean(TestIntegration.class).id())).isOne();
    assertThat(integrationRowCount(NativeIntegration.NATIVE_ID)).isOne();
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM profiles.data_mapper WHERE id = ?",
                Integer.class,
                CONTRIBUTED_MAPPER_ID))
        .isOne();
  }

  @Test
  void
      startup_whenEarlyGrantWaitsForMapperLock_runsLeaderWorkAfterPreparationAndReadiesDuringConnectWait()
          throws Exception {
    var harness = new StartupHarness();
    harness.blockConnectWait();
    var startup = Executors.newSingleThreadExecutor();
    var startupFutures = new ArrayList<Future<?>>();
    Connection lockOwner = null;
    try {
      lockOwner = dataSource.getConnection();
      lockOwner.setAutoCommit(false);
      acquireMapperAdvisoryLock(lockOwner);
      var startupContext = startup.submit(() -> startApplication(harness, true, true));
      startupFutures.add(startupContext);

      awaitAdvisoryWaiters(1);
      assertThat(harness.byodCalls()).as("BYOD waits for all preparation runners").isZero();
      assertThat(harness.startupDiscoveryCalls())
          .as("Connect startup discovery begins after preparation")
          .isZero();
      assertThat(harness.readyEvents()).as("Boot readiness waits for mapper preparation").isZero();

      lockOwner.commit();
      var context = startupContext.get(20, TimeUnit.SECONDS);
      assertThat(harness.readyLatch().await(5, TimeUnit.SECONDS))
          .as("ApplicationReadyEvent fires while auto-start waits asynchronously for Connect")
          .isTrue();
      assertThat(harness.readyEvents()).isEqualTo(1);
      assertThat(harness.byodCalls()).isEqualTo(1);
      assertThat(harness.connectEntered().await(5, TimeUnit.SECONDS)).isTrue();
      assertThat(harness.autoStartCalls()).isZero();
      assertProductionPreparationRunnerBeansAndOrders(context);

      harness.releaseConnectWait();
      awaitLatch(harness.autoStartCompletedLatch());
      assertThat(harness.autoStartCalls()).isEqualTo(1);
    } finally {
      harness.releaseConnectWait();
      cancelUnfinished(startupFutures);
      try {
        rollbackAndClose(lockOwner);
      } finally {
        terminateExecutor(startup, startupFutures);
      }
    }
  }

  @Test
  void startup_whenRequiredMapperPreparationFails_rollsBackWithoutReadyOrLeaderWork() {
    installFailingMapperTrigger();
    var harness = new StartupHarness();
    assertThatThrownBy(() -> startApplication(harness, true, true))
        .hasRootCauseMessage("ERROR: injected Core mapper preparation failure");
    assertThat(harness.readyEvents()).as("failed preparation prevents ready").isZero();
    assertThat(harness.byodCalls()).as("failed preparation prevents BYOD").isZero();
    assertThat(harness.startupDiscoveryCalls())
        .as("failed preparation prevents Connect startup discovery")
        .isZero();
    assertThat(harness.autoStartCalls()).as("failed preparation prevents auto-start").isZero();
    assertThat(mapperRowCount()).as("JDBC mapper identity insertion rolled back").isZero();
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM profiles.data_mapper WHERE id = ?",
                Integer.class,
                CONTRIBUTED_MAPPER_ID))
        .as("JDBC mapper revision insertion rolled back")
        .isZero();
  }

  @Test
  void
      leadership_whenGrantedAfterReadyAndRevokedThenRegranted_runsLeaderWorkOnceWithoutRepeatingPreparation() {
    var harness = new StartupHarness();
    var context = startApplication(harness, false, true);
    assertThat(harness.readyEvents()).isEqualTo(1);

    jdbc.update(
        "UPDATE profiles.data_mapper SET name = 'post-start marker' WHERE id = ?",
        CONTRIBUTED_MAPPER_ID);
    harness.leadership().grantNextTerm();
    awaitLatch(harness.byodCompletedLatch());
    awaitLatch(harness.autoStartCompletedLatch());

    harness.leadership().revokeCurrentTerm();
    harness.leadership().grantNextTerm();

    assertThat(harness.byodCalls()).isEqualTo(1);
    assertThat(harness.startupDiscoveryCalls()).isEqualTo(1);
    assertThat(harness.autoStartCalls()).isEqualTo(1);
    assertThat(harness.readyEvents()).isEqualTo(1);
    assertThat(
            jdbc.queryForObject(
                "SELECT name FROM profiles.data_mapper WHERE id = ?",
                String.class,
                CONTRIBUTED_MAPPER_ID))
        .as("later grants do not rerun mapper preparation")
        .isEqualTo("post-start marker");
    assertProductionPreparationRunnerBeansAndOrders(context);
  }

  private ConfigurableApplicationContext startApplication(
      StartupHarness harness, boolean grantAtApplicationStarted, boolean autoStartEnabled) {
    var app = new SpringApplicationBuilder(CorePreparationStartupTestApplication.class);
    app.web(WebApplicationType.NONE)
        .profiles("it")
        .initializers(
            new FullyQualifiedConfigurationContextInitializer(),
            context -> context.getBeanFactory().registerSingleton("startupHarness", harness))
        .listeners(
            (ApplicationListener<ApplicationStartedEvent>)
                event -> {
                  if (grantAtApplicationStarted) {
                    harness.leadership().grantNextTerm();
                  }
                },
            (ApplicationListener<ApplicationReadyEvent>) event -> harness.readyEvent());
    try {
      var context =
          app.run(
              "--spring.main.banner-mode=off",
              "--opencop.db.url=" + jdbcUrl,
              "--opencop.db.username=" + JDBC_USER,
              "--opencop.db.password=" + JDBC_PASSWORD,
              "--opencop.db.driver=" + JDBC_DRIVER,
              "--spring.datasource.hikari.connection-init-sql=" + CONNECTION_INIT_SQL,
              "--opencop.core.auto-start-enabled-data-sources-on-startup.enabled="
                  + autoStartEnabled,
              "--opencop.core.assignment-reconciliation.enabled=false");
      contexts.add(context);
      return context;
    } catch (RuntimeException | Error failure) {
      harness.leadership().destroy();
      throw failure;
    }
  }

  private void assertProductionPreparationRunnerBeansAndOrders(
      ConfigurableApplicationContext context) {
    var runners = context.getBeansOfType(ApplicationRunner.class);
    assertThat(runners.values())
        .filteredOn(IntegrationCatalogSynchronizer.class::isInstance)
        .hasSize(1);
    assertThat(runners.values()).filteredOn(PluginMapperRegistrar.class::isInstance).hasSize(1);

    List<Class<?>> expectedPreparationOrder =
        List.of(IntegrationCatalogSynchronizer.class, PluginMapperRegistrar.class);
    var orderedPreparationRunnerTypes =
        runners.values().stream()
            .filter(Ordered.class::isInstance)
            .sorted(AnnotationAwareOrderComparator.INSTANCE)
            .map(AopUtils::getTargetClass)
            .filter(expectedPreparationOrder::contains)
            .toList();
    assertThat(orderedPreparationRunnerTypes).containsExactlyElementsOf(expectedPreparationOrder);
    var leaderRunner =
        runners.entrySet().stream()
            .filter(entry -> entry.getKey().endsWith("#leaderStartupWorkRunner"))
            .map(Map.Entry::getValue)
            .findFirst()
            .orElseGet(
                () ->
                    runners.entrySet().stream()
                        .filter(entry -> entry.getKey().contains("leaderStartupWorkRunner"))
                        .map(Map.Entry::getValue)
                        .findFirst()
                        .orElseThrow(
                            () ->
                                new AssertionError(
                                    "production leader startup runner is missing from "
                                        + runners.keySet())));
    assertThat(leaderRunner).isNotInstanceOf(Ordered.class);
  }

  private void installFailingMapperTrigger() {
    jdbc.execute(
        """
        CREATE FUNCTION fail_test_mapper_startup() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION 'injected Core mapper preparation failure';
        END;
        $$
        """);
    jdbc.execute(
        """
        CREATE TRIGGER fail_test_mapper_startup
        BEFORE INSERT ON profiles.data_mapper
        FOR EACH ROW
        EXECUTE FUNCTION fail_test_mapper_startup()
        """);
  }

  private int integrationRowCount(UUID integrationId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM config.integration WHERE id = ?", Integer.class, integrationId);
  }

  private int mapperRowCount() {
    return jdbc.queryForObject(
        "SELECT count(*) FROM profiles.mapper WHERE id = ?", Integer.class, CONTRIBUTED_MAPPER_ID);
  }

  private void awaitAdvisoryWaiters(int expected) {
    Awaitility.await()
        .atMost(Duration.ofSeconds(10))
        .untilAsserted(
            () ->
                assertThat(
                        jdbc.queryForObject(
                            """
                            SELECT count(*) FROM pg_locks
                             WHERE locktype = 'advisory'
                               AND classid = ?::oid
                               AND objid = ?::oid
                               AND objsubid = 2
                               AND granted = false
                            """,
                            Integer.class,
                            MAPPER_LOCK_NAMESPACE,
                            MAPPER_LOCK_ID))
                    .isEqualTo(expected));
  }

  private static void acquireMapperAdvisoryLock(Connection connection) throws Exception {
    try (Statement statement = connection.createStatement()) {
      statement.execute(
          "SELECT 1 FROM pg_advisory_xact_lock("
              + MAPPER_LOCK_NAMESPACE
              + ", "
              + MAPPER_LOCK_ID
              + ")");
    }
  }

  private static void cancelUnfinished(List<? extends Future<?>> futures) {
    futures.stream().filter(future -> !future.isDone()).forEach(future -> future.cancel(true));
  }

  private static void terminateExecutor(
      ExecutorService executor, List<? extends Future<?>> futures) {
    cancelUnfinished(futures);
    executor.shutdownNow();
    try {
      assertThat(executor.awaitTermination(5, TimeUnit.SECONDS))
          .as("test-owned startup executor terminates within its finite cleanup bound")
          .isTrue();
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new AssertionError(
          "interrupted while terminating test-owned startup executor", interrupted);
    }
  }

  private static void rollbackAndClose(Connection connection) throws Exception {
    if (connection == null) {
      return;
    }
    try {
      if (!connection.isClosed() && !connection.getAutoCommit()) {
        connection.rollback();
      }
    } finally {
      if (!connection.isClosed()) {
        connection.close();
      }
    }
  }

  private static void awaitLatch(CountDownLatch latch) {
    try {
      assertThat(latch.await(10, TimeUnit.SECONDS))
          .as("asynchronous startup work completed")
          .isTrue();
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new AssertionError("interrupted while awaiting startup work", e);
    }
  }
}

final class StartupHarness {

  private final ScriptedLeadership leadership = new ScriptedLeadership("core");
  private final AtomicInteger readyEvents = new AtomicInteger();
  private final AtomicInteger byodCalls = new AtomicInteger();
  private final AtomicInteger startupDiscoveryCalls = new AtomicInteger();
  private final AtomicInteger autoStartCalls = new AtomicInteger();
  private final CountDownLatch readyLatch = new CountDownLatch(1);
  private final CountDownLatch byodCompleted = new CountDownLatch(1);
  private final CountDownLatch connectEntered = new CountDownLatch(1);
  private final CountDownLatch autoStartCompleted = new CountDownLatch(1);
  private final CountDownLatch releaseConnect = new CountDownLatch(1);
  private volatile boolean blockConnect;

  StartupHarness() {}

  ScriptedLeadership leadership() {
    return leadership;
  }

  ByodReconciliation byodReconciliation() {
    return () -> {
      byodCalls.incrementAndGet();
      byodCompleted.countDown();
    };
  }

  ConnectInstanceResolver connectInstanceResolver() {
    return new ConnectInstanceResolver() {
      @Override
      public List<String> getAllInstanceIds() {
        return List.of();
      }

      @Override
      public List<ConnectInstanceInfo> getRoutableInstances(Duration freshnessWait) {
        return List.of();
      }

      @Override
      public List<ConnectInstanceInfo> getRoutableInstancesForStartup(
          Duration freshnessWait, int minimumCount) {
        startupDiscoveryCalls.incrementAndGet();
        connectEntered.countDown();
        if (blockConnect) {
          try {
            if (!releaseConnect.await(15, TimeUnit.SECONDS)) {
              throw new AssertionError("test did not release the scripted Connect wait");
            }
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return List.of();
          }
        }
        return List.of();
      }

      @Override
      public List<ConnectInstanceInfo> getRoutableInstancesForCurrentRegistry(
          Duration freshnessWait) {
        return List.of();
      }
    };
  }

  DataSourceAutoStart dataSourceAutoStart() {
    return new DataSourceAutoStart() {
      @Override
      public AutoStartResult autoStartEnabledDataSources() {
        return recordAutoStart();
      }

      @Override
      public AutoStartResult autoStartEnabledDataSources(List<ConnectInstanceInfo> instances) {
        return recordAutoStart();
      }
    };
  }

  private AutoStartResult recordAutoStart() {
    autoStartCalls.incrementAndGet();
    autoStartCompleted.countDown();
    return new AutoStartResult(0, 0, 0);
  }

  void blockConnectWait() {
    blockConnect = true;
  }

  void releaseConnectWait() {
    releaseConnect.countDown();
  }

  void readyEvent() {
    readyEvents.incrementAndGet();
    readyLatch.countDown();
  }

  int readyEvents() {
    return readyEvents.get();
  }

  int byodCalls() {
    return byodCalls.get();
  }

  int startupDiscoveryCalls() {
    return startupDiscoveryCalls.get();
  }

  int autoStartCalls() {
    return autoStartCalls.get();
  }

  CountDownLatch readyLatch() {
    return readyLatch;
  }

  CountDownLatch byodCompletedLatch() {
    return byodCompleted;
  }

  CountDownLatch connectEntered() {
    return connectEntered;
  }

  CountDownLatch autoStartCompletedLatch() {
    return autoStartCompleted;
  }
}
