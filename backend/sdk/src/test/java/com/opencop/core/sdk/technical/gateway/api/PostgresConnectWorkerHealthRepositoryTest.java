// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.opencop.core.sdk.model.connect.ConnectInstanceInfo;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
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
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;

class PostgresConnectWorkerHealthRepositoryTest {

  private static PostgresGatewayRepositoryTestSupport database;
  private static NamedParameterJdbcTemplate jdbc;

  private PostgresConnectWorkerHealthRepository repository;

  @BeforeAll
  static void startDatabase() throws Exception {
    database = PostgresGatewayRepositoryTestSupport.start();
    jdbc = database.jdbc();
    jdbc.getJdbcTemplate().execute("ALTER ROLE postgres SET lock_timeout = '500ms'");
    jdbc.getJdbcTemplate().execute("ALTER ROLE postgres SET statement_timeout = '1500ms'");
  }

  @AfterAll
  static void stopDatabase() throws Exception {
    if (database != null) {
      try {
        jdbc.getJdbcTemplate().execute("ALTER ROLE postgres RESET lock_timeout");
        jdbc.getJdbcTemplate().execute("ALTER ROLE postgres RESET statement_timeout");
      } finally {
        database.close();
      }
    }
  }

  @BeforeEach
  void setUp() {
    jdbc.getJdbcTemplate().execute("TRUNCATE TABLE profiles.connect_worker_run");
    repository = new PostgresConnectWorkerHealthRepository(jdbc);
  }

  @Test
  void writeHeartbeat_insertsAndUpdatesWorkerHealth() {
    var workerRunId = UUID.randomUUID();
    writeHeartbeat(workerRunId, "connect-a", 3, "registration-a", 1, Duration.ofSeconds(30));
    writeHeartbeat(workerRunId, "connect-a", 5, "registration-a", 2, Duration.ofSeconds(30));

    var row =
        jdbc.queryForMap(
            """
            SELECT heartbeat_sequence,
                   connection_count,
                   heartbeat_expires_at > now() AS fresh,
                   stopped_at
              FROM profiles.connect_worker_run
             WHERE worker_run_id = :workerRunId
            """,
            Map.of("workerRunId", workerRunId));

    assertThat(((Number) row.get("heartbeat_sequence")).longValue()).isEqualTo(2);
    assertThat(((Number) row.get("connection_count")).intValue()).isEqualTo(5);
    assertThat(row.get("fresh")).isEqualTo(true);
    assertThat(row.get("stopped_at")).isNull();
    assertThat(repository.getAllInstanceIds()).containsExactly("connect-a");
  }

  @Test
  void routableInstancesIncludeWorkerWhoseHeartbeatAdvancesAfterRouteGate() throws Exception {
    var workerRunId = UUID.randomUUID();
    writeHeartbeat(
        workerRunId, "connect-fresh", 1, "registration-fresh", 1, Duration.ofSeconds(30));

    var updater =
        new Thread(
            () -> {
              sleep(Duration.ofMillis(50));
              writeHeartbeat(
                  workerRunId, "connect-fresh", 1, "registration-fresh", 2, Duration.ofSeconds(30));
            });
    updater.start();

    var routable = repository.getRoutableInstances(Duration.ofSeconds(1));
    updater.join();

    assertThat(routable)
        .extracting(ConnectInstanceInfo::instanceId)
        .containsExactly("connect-fresh");
    assertThat(routable.getFirst().heartbeatSequence()).isEqualTo(2);
  }

  @Test
  void routableInstancesForCurrentRegistryWaitsForBaselineWorkersToHeartbeatAfterRouteGate()
      throws Exception {
    var firstRunId = UUID.randomUUID();
    var secondRunId = UUID.randomUUID();
    writeHeartbeat(firstRunId, "connect-a", 0, "registration-a", 1, Duration.ofSeconds(30));
    writeHeartbeat(secondRunId, "connect-b", 0, "registration-b", 1, Duration.ofSeconds(30));

    var updater =
        new Thread(
            () -> {
              sleep(Duration.ofMillis(50));
              writeHeartbeat(
                  firstRunId, "connect-a", 0, "registration-a", 2, Duration.ofSeconds(30));
              sleep(Duration.ofMillis(250));
              writeHeartbeat(
                  secondRunId, "connect-b", 0, "registration-b", 2, Duration.ofSeconds(30));
            });
    updater.start();

    var routable = repository.getRoutableInstancesForCurrentRegistry(Duration.ofSeconds(1));
    updater.join();

    assertThat(routable)
        .extracting(ConnectInstanceInfo::instanceId)
        .containsExactly("connect-a", "connect-b");
    assertThat(routable).extracting(ConnectInstanceInfo::heartbeatSequence).containsOnly(2L);
  }

  @Test
  void missingAndExpiredWorkersAreNotRoutable() {
    assertThat(repository.getAllInstanceIds()).isEmpty();
    assertThat(repository.getRoutableInstances(Duration.ofMillis(10))).isEmpty();

    writeHeartbeat(
        UUID.randomUUID(), "connect-expired", 0, "registration-expired", 1, Duration.ofMillis(-1));

    assertThat(repository.getAllInstanceIds()).isEmpty();
    assertThat(repository.getRoutableInstances(Duration.ofMillis(10))).isEmpty();
  }

  @Test
  void markStoppedRemovesWorkerFromFreshQueries() {
    var workerRunId = UUID.randomUUID();
    writeHeartbeat(
        workerRunId, "connect-stopped", 1, "registration-stopped", 1, Duration.ofSeconds(30));

    repository.markStopped(workerRunId);

    assertThat(repository.getAllInstanceIds()).isEmpty();
    assertThat(repository.getRoutableInstances(Duration.ofMillis(10))).isEmpty();
  }

  @Test
  void replacedWorkerRunForSameInstanceIsRouteFreshAndPreservesHistory() throws Exception {
    var oldRunId = UUID.randomUUID();
    var newRunId = UUID.randomUUID();
    writeHeartbeat(oldRunId, "connect-replaced", 2, "registration-old", 1, Duration.ofSeconds(30));

    var updater =
        new Thread(
            () -> {
              sleep(Duration.ofMillis(50));
              writeHeartbeat(
                  newRunId, "connect-replaced", 1, "registration-new", 1, Duration.ofSeconds(30));
            });
    updater.start();

    var routable = repository.getRoutableInstances(Duration.ofSeconds(1));
    updater.join();

    assertThat(routable).hasSize(1);
    assertThat(routable.getFirst().instanceId()).isEqualTo("connect-replaced");
    assertThat(routable.getFirst().registrationId()).isEqualTo("registration-new");
    assertThat(countRunsForInstance("connect-replaced")).isEqualTo(2);
  }

  @Test
  void leastLoadedRoutableAssignmentIgnoresNonAdvancingLowerLoadWorker() throws Exception {
    writeHeartbeat(
        UUID.randomUUID(),
        "connect-stale-low",
        0,
        "registration-stale-low",
        1,
        Duration.ofSeconds(30));
    var freshRunId = UUID.randomUUID();
    writeHeartbeat(
        freshRunId,
        "connect-fresh-higher",
        4,
        "registration-fresh-higher",
        1,
        Duration.ofSeconds(30));

    var updater =
        new Thread(
            () -> {
              sleep(Duration.ofMillis(50));
              writeHeartbeat(
                  freshRunId,
                  "connect-fresh-higher",
                  4,
                  "registration-fresh-higher",
                  2,
                  Duration.ofSeconds(30));
            });
    updater.start();

    var assigned = repository.getNextRoutableInstanceForAssignment(Duration.ofSeconds(1));
    updater.join();

    assertThat(assigned).isEqualTo("connect-fresh-higher");
  }

  @Test
  void startupDiscovery_unchangedCapturedRegistrationExpiresWithoutDeletingHistory() {
    var workerRunId = UUID.randomUUID();
    writeHeartbeat(workerRunId, "connect-old", 1, "registration-old", 1, Duration.ofSeconds(30));

    var routable = repository.getRoutableInstancesForStartup(Duration.ZERO, 1);

    assertThat(routable).isEmpty();
    assertThat(repository.getAllInstanceIds()).isEmpty();
    assertThat(countRunsForInstance("connect-old")).isEqualTo(1);
    assertThat(
            jdbc.queryForObject(
                """
                SELECT heartbeat_expires_at <= now()
                  FROM profiles.connect_worker_run
                 WHERE registration_id = 'registration-old'
                """,
                Map.of(),
                Boolean.class))
        .isTrue();
  }

  @Test
  void startupDiscovery_advancingCapturedRegistrationRemainsRoutable() throws Exception {
    var workerRunId = UUID.randomUUID();
    writeHeartbeat(workerRunId, "connect-a", 1, "registration-a", 1, Duration.ofSeconds(30));
    var snapshotObserved = new CountDownLatch(1);
    var observedRepository = startupObservedRepository(snapshotObserved, new CountDownLatch(0));
    var executor = Executors.newSingleThreadExecutor();
    Future<List<ConnectInstanceInfo>> future = null;
    try {
      future =
          executor.submit(
              () -> observedRepository.getRoutableInstancesForStartup(Duration.ofSeconds(2), 1));
      assertThat(snapshotObserved.await(1, TimeUnit.SECONDS)).isTrue();

      writeHeartbeat(workerRunId, "connect-a", 1, "registration-a", 2, Duration.ofSeconds(30));

      var routable = future.get(3, TimeUnit.SECONDS);
      assertThat(routable).extracting(ConnectInstanceInfo::instanceId).containsExactly("connect-a");
      assertThat(routable.getFirst().heartbeatSequence()).isEqualTo(2);
      assertThat(repository.getAllInstanceIds()).containsExactly("connect-a");
      assertThat(countRunsForInstance("connect-a")).isEqualTo(1);
    } finally {
      terminateExecutor(executor, future);
    }
  }

  @Test
  void startupDiscovery_newRegistrationAfterSnapshotIsRoutable() throws Exception {
    var snapshotObserved = new CountDownLatch(1);
    var observedRepository = startupObservedRepository(snapshotObserved, new CountDownLatch(0));
    var executor = Executors.newSingleThreadExecutor();
    Future<List<ConnectInstanceInfo>> future = null;
    try {
      future =
          executor.submit(
              () -> observedRepository.getRoutableInstancesForStartup(Duration.ofSeconds(2), 1));
      assertThat(snapshotObserved.await(1, TimeUnit.SECONDS)).isTrue();

      writeHeartbeat(
          UUID.randomUUID(), "connect-new", 0, "registration-new", 1, Duration.ofSeconds(30));

      assertThat(future.get(3, TimeUnit.SECONDS))
          .extracting(ConnectInstanceInfo::instanceId)
          .containsExactly("connect-new");
      assertThat(repository.getAllInstanceIds()).containsExactly("connect-new");
    } finally {
      terminateExecutor(executor, future);
    }
  }

  @Test
  void startupDiscovery_timeoutReturnsPartialRouteFreshSubset() throws Exception {
    writeHeartbeat(
        UUID.randomUUID(), "connect-old", 0, "registration-old", 1, Duration.ofSeconds(30));
    var snapshotObserved = new CountDownLatch(1);
    var firstPollObserved = new CountDownLatch(1);
    var observedRepository = startupObservedRepository(snapshotObserved, firstPollObserved);
    var executor = Executors.newSingleThreadExecutor();
    Future<List<ConnectInstanceInfo>> future = null;
    try {
      future =
          executor.submit(
              () -> observedRepository.getRoutableInstancesForStartup(Duration.ofMillis(450), 2));
      assertThat(snapshotObserved.await(1, TimeUnit.SECONDS)).isTrue();
      assertThat(firstPollObserved.await(1, TimeUnit.SECONDS)).isTrue();
      writeHeartbeat(
          UUID.randomUUID(), "connect-new", 0, "registration-new", 1, Duration.ofSeconds(30));

      assertThat(future.get(2, TimeUnit.SECONDS))
          .extracting(ConnectInstanceInfo::instanceId)
          .containsExactly("connect-new");
      assertThat(repository.getAllInstanceIds()).containsExactly("connect-new");
      assertThat(countRunsForInstance("connect-old")).isEqualTo(1);
    } finally {
      terminateExecutor(executor, future);
    }
  }

  @Test
  void startupDiscovery_capturesOlderSameInstanceRunAndRejectsFallback() throws Exception {
    var olderRunId = UUID.randomUUID();
    var newerRunId = UUID.randomUUID();
    writeHeartbeat(
        olderRunId, "connect-replaced", 1, "registration-older", 1, Duration.ofSeconds(30));
    writeHeartbeat(
        newerRunId, "connect-replaced", 1, "registration-newer", 1, Duration.ofSeconds(30));
    var snapshotObserved = new CountDownLatch(1);
    var releaseSnapshot = new CountDownLatch(1);
    var observations =
        new StartupObservingNamedParameterJdbcTemplate(
            jdbc, snapshotObserved, new CountDownLatch(0), releaseSnapshot);
    var observedRepository = new PostgresConnectWorkerHealthRepository(observations);
    var executor =
        Executors.newSingleThreadExecutor(task -> new Thread(task, "startup-fallback-discovery"));
    Future<List<ConnectInstanceInfo>> future = null;
    try {
      future =
          executor.submit(
              () -> observedRepository.getRoutableInstancesForStartup(Duration.ZERO, 1));
      assertThat(snapshotObserved.await(1, TimeUnit.SECONDS)).isTrue();

      repository.markStopped(newerRunId);
      releaseSnapshot.countDown();

      assertThat(future.get(2, TimeUnit.SECONDS)).isEmpty();
      assertThat(observations.latestFreshWorkerInfos())
          .extracting(ConnectInstanceInfo::registrationId)
          .containsExactly("registration-older");
      assertThat(repository.getAllInstanceIds()).isEmpty();
      assertThat(countRunsForInstance("connect-replaced")).isEqualTo(2);
      assertThat(
              jdbc.queryForObject(
                  """
                  SELECT heartbeat_expires_at <= now()
                    FROM profiles.connect_worker_run
                   WHERE registration_id = 'registration-older'
                  """,
                  Map.of(),
                  Boolean.class))
          .isTrue();
    } finally {
      releaseSnapshot.countDown();
      terminateExecutor(executor, future);
    }
  }

  @Test
  void startupDiscovery_heartbeatCommittedAfterFinalPollSurvivesGuardedExpiry() throws Exception {
    var workerRunId = UUID.randomUUID();
    writeHeartbeat(workerRunId, "connect-a", 1, "registration-a", 1, Duration.ofSeconds(30));
    var snapshotObserved = new CountDownLatch(1);
    var firstPollObserved = new CountDownLatch(1);
    var cleanupReached = new CountDownLatch(1);
    var releaseCleanup = new CountDownLatch(1);
    var observedRepository =
        startupObservedRepository(
            snapshotObserved, firstPollObserved, cleanupReached, releaseCleanup);
    var executor = Executors.newSingleThreadExecutor();
    Future<List<ConnectInstanceInfo>> future = null;
    try {
      future =
          executor.submit(
              () -> observedRepository.getRoutableInstancesForStartup(Duration.ZERO, 1));
      assertThat(snapshotObserved.await(1, TimeUnit.SECONDS)).isTrue();
      assertThat(firstPollObserved.await(1, TimeUnit.SECONDS)).isTrue();
      assertThat(cleanupReached.await(2, TimeUnit.SECONDS)).isTrue();

      writeHeartbeat(workerRunId, "connect-a", 1, "registration-a", 2, Duration.ofSeconds(30));
      releaseCleanup.countDown();

      assertThat(future.get(2, TimeUnit.SECONDS)).isEmpty();
      assertThat(repository.getAllInstanceIds()).containsExactly("connect-a");
      assertThat(
              jdbc.queryForObject(
                  """
                  SELECT heartbeat_sequence = 2 AND heartbeat_expires_at > now()
                    FROM profiles.connect_worker_run
                   WHERE registration_id = 'registration-a'
                  """,
                  Map.of(),
                  Boolean.class))
          .isTrue();
    } finally {
      releaseCleanup.countDown();
      terminateExecutor(executor, future);
    }
  }

  @Test
  void startupDiscovery_initialSnapshotLockTimeoutPropagates() throws Exception {
    writeHeartbeat(UUID.randomUUID(), "connect-a", 1, "registration-a", 1, Duration.ofSeconds(30));
    jdbc.getJdbcTemplate().execute("ALTER ROLE postgres SET lock_timeout = '150ms'");
    var lockOwner = jdbc.getJdbcTemplate().getDataSource().getConnection();
    var executor = Executors.newSingleThreadExecutor();
    Future<?> future = null;
    try {
      lockOwner.setAutoCommit(false);
      try (var statement = lockOwner.createStatement()) {
        statement.execute("LOCK TABLE profiles.connect_worker_run IN ACCESS EXCLUSIVE MODE");
      }
      var discoveryFuture =
          executor.submit(() -> repository.getRoutableInstancesForStartup(Duration.ZERO, 1));
      future = discoveryFuture;

      assertThatThrownBy(() -> discoveryFuture.get(2, TimeUnit.SECONDS))
          .isInstanceOf(ExecutionException.class)
          .hasCauseInstanceOf(DataAccessException.class);
    } finally {
      cleanupSqlThenTerminateExecutor(
          executor,
          future,
          () -> {
            try {
              lockOwner.rollback();
            } finally {
              try {
                lockOwner.close();
              } finally {
                jdbc.getJdbcTemplate().execute("ALTER ROLE postgres RESET lock_timeout");
              }
            }
          });
    }

    assertThat(repository.getAllInstanceIds()).containsExactly("connect-a");
  }

  @Test
  void startupDiscovery_interruptionSkipsCleanup() throws Exception {
    writeHeartbeat(UUID.randomUUID(), "connect-a", 1, "registration-a", 1, Duration.ofSeconds(30));
    var snapshotObserved = new CountDownLatch(1);
    var firstPollObserved = new CountDownLatch(1);
    var observedRepository = startupObservedRepository(snapshotObserved, firstPollObserved);
    var executor = Executors.newSingleThreadExecutor();
    var discoveryThread = new AtomicReference<Thread>();
    var interruptedAfterReturn = new AtomicBoolean();
    Future<List<ConnectInstanceInfo>> future = null;
    try {
      future =
          executor.submit(
              () -> {
                discoveryThread.set(Thread.currentThread());
                var routable =
                    observedRepository.getRoutableInstancesForStartup(Duration.ofSeconds(30), 1);
                interruptedAfterReturn.set(Thread.currentThread().isInterrupted());
                return routable;
              });
      assertThat(snapshotObserved.await(1, TimeUnit.SECONDS)).isTrue();
      assertThat(firstPollObserved.await(1, TimeUnit.SECONDS)).isTrue();

      discoveryThread.get().interrupt();

      assertThat(future.get(2, TimeUnit.SECONDS)).isEmpty();
      assertThat(interruptedAfterReturn).isTrue();
      assertThat(repository.getAllInstanceIds()).containsExactly("connect-a");
      assertThat(
              jdbc.queryForObject(
                  """
                  SELECT heartbeat_expires_at > now()
                    FROM profiles.connect_worker_run
                   WHERE registration_id = 'registration-a'
                  """,
                  Map.of(),
                  Boolean.class))
          .isTrue();
    } finally {
      terminateExecutor(executor, future);
    }
  }

  @Test
  void deleteStoppedOrExpiredOlderThan_deletesOnlyRunsBeyondRetention() {
    var stoppedOldRunId = UUID.randomUUID();
    writeHeartbeat(
        stoppedOldRunId,
        "connect-stopped-old",
        1,
        "registration-stopped-old",
        1,
        Duration.ofSeconds(30));
    repository.markStopped(stoppedOldRunId);
    jdbc.update(
        """
        UPDATE profiles.connect_worker_run
           SET stopped_at = now() - INTERVAL '2 hours'
         WHERE worker_run_id = :workerRunId
        """,
        Map.of("workerRunId", stoppedOldRunId));

    var stoppedRecentRunId = UUID.randomUUID();
    writeHeartbeat(
        stoppedRecentRunId,
        "connect-stopped-recent",
        1,
        "registration-stopped-recent",
        1,
        Duration.ofSeconds(30));
    repository.markStopped(stoppedRecentRunId);

    writeHeartbeat(
        UUID.randomUUID(),
        "connect-expired-old",
        1,
        "registration-expired-old",
        1,
        Duration.ofHours(-2));
    writeHeartbeat(
        UUID.randomUUID(),
        "connect-expired-recent",
        1,
        "registration-expired-recent",
        1,
        Duration.ofSeconds(-1));
    writeHeartbeat(
        UUID.randomUUID(), "connect-fresh", 1, "registration-fresh", 1, Duration.ofSeconds(30));

    var deleted = repository.deleteStoppedOrExpiredOlderThan(Duration.ofHours(1));

    assertThat(deleted).isEqualTo(2);
    assertThat(countAllRuns()).isEqualTo(3);
    assertThat(countRunsForInstance("connect-stopped-recent")).isEqualTo(1);
    assertThat(countRunsForInstance("connect-expired-recent")).isEqualTo(1);
    assertThat(countRunsForInstance("connect-fresh")).isEqualTo(1);
  }

  private void writeHeartbeat(
      UUID workerRunId,
      String instanceId,
      int connectionCount,
      String registrationId,
      long heartbeatSequence,
      Duration heartbeatTtl) {
    repository.writeHeartbeat(
        workerRunId,
        new ConnectInstanceInfo(
            instanceId, Instant.now(), connectionCount, registrationId, heartbeatSequence),
        heartbeatTtl);
  }

  private int countRunsForInstance(String instanceId) {
    return jdbc.queryForObject(
        "SELECT COUNT(*) FROM profiles.connect_worker_run WHERE instance_id = :instanceId",
        Map.of("instanceId", instanceId),
        Integer.class);
  }

  private int countAllRuns() {
    return jdbc.queryForObject(
        "SELECT COUNT(*) FROM profiles.connect_worker_run", Map.of(), Integer.class);
  }

  private PostgresConnectWorkerHealthRepository startupObservedRepository(
      CountDownLatch snapshotObserved, CountDownLatch firstPollObserved) {
    return new PostgresConnectWorkerHealthRepository(
        new StartupObservingNamedParameterJdbcTemplate(jdbc, snapshotObserved, firstPollObserved));
  }

  private PostgresConnectWorkerHealthRepository startupObservedRepository(
      CountDownLatch snapshotObserved,
      CountDownLatch firstPollObserved,
      CountDownLatch cleanupReached,
      CountDownLatch releaseCleanup) {
    return new PostgresConnectWorkerHealthRepository(
        new StartupObservingNamedParameterJdbcTemplate(
            jdbc, snapshotObserved, firstPollObserved, cleanupReached, releaseCleanup));
  }

  private static void terminateExecutor(ExecutorService executor, @Nullable Future<?> future) {
    if (future != null) {
      future.cancel(true);
    }
    executor.shutdownNow();
    try {
      assertThat(executor.awaitTermination(3, TimeUnit.SECONDS))
          .as("test-owned repository executor terminates")
          .isTrue();
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new AssertionError("interrupted while terminating test executor", interrupted);
    }
  }

  private static void cleanupSqlThenTerminateExecutor(
      ExecutorService executor, @Nullable Future<?> future, SqlCleanup sqlCleanup)
      throws SQLException {
    try {
      sqlCleanup.run();
    } finally {
      terminateExecutor(executor, future);
    }
  }

  @FunctionalInterface
  private interface SqlCleanup {
    void run() throws SQLException;
  }

  private static void sleep(Duration duration) {
    try {
      Thread.sleep(duration.toMillis());
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException(e);
    }
  }

  @NullMarked
  private static final class StartupObservingNamedParameterJdbcTemplate
      extends NamedParameterJdbcTemplate {
    private final CountDownLatch startupSnapshotCompleted;
    private final CountDownLatch firstFreshWorkerQueryCompleted;
    private final @Nullable CountDownLatch cleanupReached;
    private final @Nullable CountDownLatch releaseCleanup;
    private final CountDownLatch releaseSnapshot;
    private final AtomicReference<List<ConnectInstanceInfo>> latestFreshWorkerInfos =
        new AtomicReference<>(List.of());

    private StartupObservingNamedParameterJdbcTemplate(
        NamedParameterJdbcTemplate delegate,
        CountDownLatch startupSnapshotCompleted,
        CountDownLatch firstFreshWorkerQueryCompleted) {
      this(
          delegate,
          startupSnapshotCompleted,
          firstFreshWorkerQueryCompleted,
          null,
          null,
          new CountDownLatch(0));
    }

    private StartupObservingNamedParameterJdbcTemplate(
        NamedParameterJdbcTemplate delegate,
        CountDownLatch startupSnapshotCompleted,
        CountDownLatch firstFreshWorkerQueryCompleted,
        CountDownLatch releaseSnapshot) {
      this(
          delegate,
          startupSnapshotCompleted,
          firstFreshWorkerQueryCompleted,
          null,
          null,
          releaseSnapshot);
    }

    private StartupObservingNamedParameterJdbcTemplate(
        NamedParameterJdbcTemplate delegate,
        CountDownLatch startupSnapshotCompleted,
        CountDownLatch firstFreshWorkerQueryCompleted,
        CountDownLatch cleanupReached,
        CountDownLatch releaseCleanup) {
      this(
          delegate,
          startupSnapshotCompleted,
          firstFreshWorkerQueryCompleted,
          cleanupReached,
          releaseCleanup,
          new CountDownLatch(0));
    }

    private StartupObservingNamedParameterJdbcTemplate(
        NamedParameterJdbcTemplate delegate,
        CountDownLatch startupSnapshotCompleted,
        CountDownLatch firstFreshWorkerQueryCompleted,
        @Nullable CountDownLatch cleanupReached,
        @Nullable CountDownLatch releaseCleanup,
        CountDownLatch releaseSnapshot) {
      super(delegate.getJdbcOperations());
      this.startupSnapshotCompleted = startupSnapshotCompleted;
      this.firstFreshWorkerQueryCompleted = firstFreshWorkerQueryCompleted;
      this.cleanupReached = cleanupReached;
      this.releaseCleanup = releaseCleanup;
      this.releaseSnapshot = releaseSnapshot;
    }

    List<ConnectInstanceInfo> latestFreshWorkerInfos() {
      return latestFreshWorkerInfos.get();
    }

    @Override
    public <T> List<T> query(String sql, RowMapper<T> rowMapper) throws DataAccessException {
      var result = super.query(sql, rowMapper);
      if (isStartupSnapshotQuery(sql)) {
        startupSnapshotCompleted.countDown();
        awaitBarrier(releaseSnapshot, "startup snapshot");
      } else if (isFreshWorkerQuery(sql)) {
        latestFreshWorkerInfos.set(
            ((List<?>) result).stream().map(ConnectInstanceInfo.class::cast).toList());
        firstFreshWorkerQueryCompleted.countDown();
      }
      return result;
    }

    @Override
    public int[] batchUpdate(String sql, SqlParameterSource[] batchArgs)
        throws DataAccessException {
      if (cleanupReached != null
          && releaseCleanup != null
          && sql.contains("SET heartbeat_expires_at = now()")) {
        cleanupReached.countDown();
        awaitBarrier(releaseCleanup, "startup cleanup");
      }
      return super.batchUpdate(sql, batchArgs);
    }

    private static void awaitBarrier(CountDownLatch barrier, String name) {
      try {
        if (!barrier.await(5, TimeUnit.SECONDS)) {
          throw new AssertionError("timed out waiting to release " + name + " barrier");
        }
      } catch (InterruptedException interrupted) {
        Thread.currentThread().interrupt();
        throw new IllegalStateException("interrupted at " + name + " barrier", interrupted);
      }
    }

    private static boolean isStartupSnapshotQuery(String sql) {
      return sql.contains("FROM profiles.connect_worker_run")
          && !sql.contains("DISTINCT ON (instance_id)");
    }

    private static boolean isFreshWorkerQuery(String sql) {
      return sql.contains("FROM profiles.connect_worker_run")
          && sql.contains("DISTINCT ON (instance_id)");
    }
  }
}
