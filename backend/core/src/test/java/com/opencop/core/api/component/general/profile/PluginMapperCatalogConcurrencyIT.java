// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.component.general.profile;

import static com.opencop.core.api.component.general.profile.PluginMapperRegistrationTestApplication.BLANK_NAME_ID;
import static com.opencop.core.api.component.general.profile.PluginMapperRegistrationTestApplication.DUPLICATE_ID;
import static com.opencop.core.api.component.general.profile.PluginMapperRegistrationTestApplication.FIRST_DUPLICATE_NAME_ID;
import static com.opencop.core.api.component.general.profile.PluginMapperRegistrationTestApplication.GEOJSON_MAPPER_ID;
import static com.opencop.core.api.component.general.profile.PluginMapperRegistrationTestApplication.KLV_MAPPER_ID;
import static com.opencop.core.api.component.general.profile.PluginMapperRegistrationTestApplication.MAPPER_ID;
import static com.opencop.core.api.component.general.profile.PluginMapperRegistrationTestApplication.NEGATIVE_VERSION_ID;
import static com.opencop.core.api.component.general.profile.PluginMapperRegistrationTestApplication.SECOND_DUPLICATE_NAME_ID;
import static com.opencop.core.api.component.general.profile.PluginMapperRegistrationTestApplication.TAK_MAPPER_ID;
import static com.opencop.core.api.component.general.profile.PluginMapperRegistrationTestApplication.TEST_INTEGRATION;
import static com.opencop.core.api.component.general.profile.PluginMapperRegistrationTestApplication.ZERO_VERSION_ID;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;

import com.opencop.core.api.general.ports.gateway.profile.MapperCatalogGateway;
import com.opencop.core.api.general.ports.usecase.profile.mapping.PluginMapperCatalogReconciliation;
import com.opencop.core.sdk.component.database.AbstractDatabaseIT;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import javax.sql.DataSource;
import org.awaitility.Awaitility;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/**
 * Proves the mapper reconciliation lock and rollback against real independent PostgreSQL sessions.
 */
@SpringBootTest(
    classes = PluginMapperRegistrationTestApplication.class,
    properties =
        "spring.datasource.hikari.connection-init-sql="
            + "SELECT set_config('lock_timeout','15s',false),"
            + "set_config('statement_timeout','30s',false)")
@ActiveProfiles("it")
class PluginMapperCatalogConcurrencyIT extends AbstractDatabaseIT {

  private static final int CONTENDERS = 3;
  private static final Duration EXECUTOR_TERMINATION_TIMEOUT = Duration.ofSeconds(5);
  // The mapper-reconciliation advisory lock keys (ASCII "OCOP", lock 1), pinned here rather than
  // read from the adapter, so a changed production key fails this test.
  private static final int LOCK_NAMESPACE = 0x4F434F50;
  private static final int LOCK_ID = 1;
  private static final List<UUID> ACCEPTED_MAPPER_IDS =
      List.of(MAPPER_ID, TAK_MAPPER_ID, GEOJSON_MAPPER_ID, KLV_MAPPER_ID);
  private static final List<UUID> REJECTED_MAPPER_IDS =
      List.of(
          BLANK_NAME_ID,
          ZERO_VERSION_ID,
          NEGATIVE_VERSION_ID,
          DUPLICATE_ID,
          FIRST_DUPLICATE_NAME_ID,
          SECOND_DUPLICATE_NAME_ID);

  @Autowired private PluginMapperCatalogReconciliation usecase;
  @Autowired private JdbcTemplate jdbc;
  @Autowired private DataSource dataSource;
  @MockitoSpyBean private MapperCatalogGateway catalog;

  @BeforeEach
  void clearMapperFixturesBeforeContention() {
    clearMapperFixtures();
    jdbc.update(
        """
        INSERT INTO config.integration (id, name, description)
        VALUES (?, 'Test integration', 'Mapper concurrency test integration')
        ON CONFLICT (id) DO NOTHING
        """,
        TEST_INTEGRATION.id());
  }

  @AfterEach
  void clearMapperFixtures() {
    // Mappers owned by an integration would block other suites from emptying the catalog.
    jdbc.update("DELETE FROM profiles.data_source");
    jdbc.update("DELETE FROM profiles.data_mapper");
    jdbc.update("DELETE FROM profiles.mapper");
  }

  @Test
  void reconcile_whenThreeContendersWaitOnTheAdvisoryLock_insertsEachAcceptedMapperOnce()
      throws Exception {
    var contenders = Executors.newFixedThreadPool(CONTENDERS);
    var completions = new ArrayList<Future<?>>(CONTENDERS);
    var start = new CountDownLatch(1);
    Connection lockOwner = null;
    try {
      lockOwner = dataSource.getConnection();
      lockOwner.setAutoCommit(false);
      acquireAdvisoryLock(lockOwner);

      var ready = new CountDownLatch(CONTENDERS);
      for (int i = 0; i < CONTENDERS; i++) {
        completions.add(
            contenders.submit(
                () -> {
                  ready.countDown();
                  if (!start.await(5, TimeUnit.SECONDS)) {
                    throw new AssertionError("reconciliation contender was not released");
                  }
                  usecase.reconcile();
                  return null;
                }));
      }

      assertThat(ready.await(5, TimeUnit.SECONDS)).as("all contenders ready").isTrue();
      start.countDown();
      awaitWaiterCount(CONTENDERS);

      lockOwner.commit();
      for (var completion : completions) {
        completion.get(10, TimeUnit.SECONDS);
      }

      assertAcceptedContributionsWereRegisteredOnce();
      assertRejectedContributionsRemainAbsent();
      assertThat(advisoryLockRows()).as("reconciliation lock released").isZero();
    } finally {
      start.countDown();
      cancelUnfinished(completions);
      try {
        rollbackAndClose(lockOwner);
      } finally {
        terminateExecutor(contenders, completions);
      }
    }
  }

  @Test
  void reconcile_whenAWriteFailsAfterMixedJPAAndJDBCChanges_rollsBackAndReleasesWaiter()
      throws Exception {
    seedStalePluginMapper();
    var writesApplied = new CountDownLatch(1);
    var allowRollback = new CountDownLatch(1);
    var failOnce = new AtomicBoolean();
    var transactionView = new AtomicReference<UncommittedWrites>();
    var failure =
        injectFailureAfterFirstCatalogWrite(
            writesApplied, allowRollback, failOnce, transactionView);

    var contenders = Executors.newFixedThreadPool(2);
    var futures = new ArrayList<Future<?>>(2);
    try {
      var failed = contenders.submit(usecase::reconcile);
      futures.add(failed);
      assertThat(writesApplied.await(5, TimeUnit.SECONDS))
          .as("JPA metadata/lifecycle updates and JDBC insertion reached the injected failure")
          .isTrue();
      assertUncommittedCatalogWritesAreIsolated(transactionView.get());

      var waiter = contenders.submit(usecase::reconcile);
      futures.add(waiter);
      awaitWaiterCount(1);
      allowRollback.countDown();

      assertThatThrownBy(() -> failed.get(10, TimeUnit.SECONDS))
          .isInstanceOf(ExecutionException.class)
          .hasRootCauseInstanceOf(IllegalStateException.class)
          .hasRootCauseMessage(failure.getMessage());
      waiter.get(10, TimeUnit.SECONDS);

      assertCatalogCommittedAfterRollbackAndWaiter();
    } finally {
      allowRollback.countDown();
      cancelUnfinished(futures);
      terminateExecutor(contenders, futures);
    }
  }

  private IllegalStateException injectFailureAfterFirstCatalogWrite(
      CountDownLatch writesApplied,
      CountDownLatch allowRollback,
      AtomicBoolean failOnce,
      AtomicReference<UncommittedWrites> transactionView) {
    var failure = new IllegalStateException("induced failure after mapper catalog writes");
    doAnswer(
            invocation -> {
              var result = invocation.callRealMethod();
              if (failOnce.compareAndSet(false, true)) {
                transactionView.set(
                    new UncommittedWrites(
                        jdbc.queryForMap(
                            "SELECT name, description, archived FROM profiles.data_mapper WHERE id = ?",
                            MAPPER_ID),
                        mapperRowCount(GEOJSON_MAPPER_ID)));
                writesApplied.countDown();
                if (!allowRollback.await(10, TimeUnit.SECONDS)) {
                  throw new AssertionError("test did not release the injected transaction");
                }
                throw failure;
              }
              return result;
            })
        .when(catalog)
        .reconcileAvailability(eq(MAPPER_ID), eq(false));
    return failure;
  }

  private void assertUncommittedCatalogWritesAreIsolated(UncommittedWrites transactionView) {
    assertThat(transactionView)
        .isEqualTo(
            new UncommittedWrites(
                Map.of(
                    "name", "Selectable plugin mapper",
                    "description", "Provider-declared description",
                    "archived", false),
                1));

    // This query uses an independent connection and must see neither kind of uncommitted write.
    assertThat(
            jdbc.queryForMap(
                "SELECT name, description, archived FROM profiles.data_mapper WHERE id = ?",
                MAPPER_ID))
        .containsEntry("name", "Old mapper name")
        .containsEntry("description", "Old mapper description")
        .containsEntry("archived", true);
    assertThat(mapperRowCount(GEOJSON_MAPPER_ID)).isZero();
  }

  private void assertCatalogCommittedAfterRollbackAndWaiter() {
    assertAcceptedContributionsWereRegisteredOnce();
    assertThat(mapperRowCount(GEOJSON_MAPPER_ID)).isEqualTo(1);
    assertThat(
            jdbc.queryForMap(
                "SELECT name, description, archived FROM profiles.data_mapper WHERE id = ?",
                MAPPER_ID))
        .containsEntry("name", "Selectable plugin mapper")
        .containsEntry("description", "Provider-declared description")
        .containsEntry("archived", false);
    assertThat(advisoryLockRows()).as("rollback and waiter both released the lock").isZero();
  }

  private void seedStalePluginMapper() {
    jdbc.update(
        """
        INSERT INTO profiles.mapper (id, qualifier, integration_id)
        VALUES (?, 'INGRESS'::profiles.mapper_qualifier, ?)
        """,
        MAPPER_ID,
        TEST_INTEGRATION.id());
    jdbc.update(
        """
        INSERT INTO profiles.data_mapper
          (id, version, name, description, editable, mapper, archived)
        VALUES (?, 7, 'Old mapper name', 'Old mapper description', false,
                CAST('null' AS jsonb), true)
        """,
        MAPPER_ID);
  }

  private void assertAcceptedContributionsWereRegisteredOnce() {
    for (var mapperId : ACCEPTED_MAPPER_IDS) {
      assertThat(mapperRowCount(mapperId))
          .as("mapper %s has one catalog revision", mapperId)
          .isEqualTo(1);
    }
    assertThat(
            jdbc.queryForObject(
                "SELECT integration_id FROM profiles.mapper WHERE id = ?", UUID.class, MAPPER_ID))
        .isEqualTo(TEST_INTEGRATION.id());
    assertThat(
            jdbc.queryForMap(
                "SELECT version, name, description, editable, archived"
                    + " FROM profiles.data_mapper WHERE id = ?",
                MAPPER_ID))
        .containsEntry("version", 7)
        .containsEntry("name", "Selectable plugin mapper")
        .containsEntry("description", "Provider-declared description")
        .containsEntry("editable", false)
        .containsEntry("archived", false);
  }

  private void assertRejectedContributionsRemainAbsent() {
    for (var mapperId : REJECTED_MAPPER_IDS) {
      assertThat(mapperRowCount(mapperId))
          .as("rejected mapper %s remains absent", mapperId)
          .isZero();
    }
  }

  private int mapperRowCount(UUID mapperId) {
    return jdbc.queryForObject(
        "SELECT COUNT(*) FROM profiles.data_mapper WHERE id = ?", Integer.class, mapperId);
  }

  private int advisoryWaiters() {
    return jdbc.queryForObject(
        """
        SELECT count(*)
          FROM pg_locks
         WHERE locktype = 'advisory'
           AND classid = ?::oid
           AND objid = ?::oid
           AND objsubid = 2
           AND granted = false
        """,
        Integer.class,
        LOCK_NAMESPACE,
        LOCK_ID);
  }

  private int advisoryLockRows() {
    return jdbc.queryForObject(
        """
        SELECT count(*)
          FROM pg_locks
         WHERE locktype = 'advisory'
           AND classid = ?::oid
           AND objid = ?::oid
           AND objsubid = 2
        """,
        Integer.class,
        LOCK_NAMESPACE,
        LOCK_ID);
  }

  private void awaitWaiterCount(int expected) {
    Awaitility.await()
        .atMost(Duration.ofSeconds(5))
        .untilAsserted(() -> assertThat(advisoryWaiters()).isEqualTo(expected));
  }

  private static void acquireAdvisoryLock(Connection connection) throws Exception {
    try (Statement statement = connection.createStatement()) {
      statement.execute(
          "SELECT 1 FROM pg_advisory_xact_lock(" + LOCK_NAMESPACE + ", " + LOCK_ID + ")");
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
      assertThat(
              executor.awaitTermination(
                  EXECUTOR_TERMINATION_TIMEOUT.toMillis(), TimeUnit.MILLISECONDS))
          .as("test-owned executor terminates within its finite cleanup bound")
          .isTrue();
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new AssertionError("interrupted while terminating test-owned executor", interrupted);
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

  private record UncommittedWrites(Map<String, Object> mapper, int insertedMapperRows) {}
}
