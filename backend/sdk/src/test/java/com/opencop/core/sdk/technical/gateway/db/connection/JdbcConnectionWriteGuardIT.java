// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.connection;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.model.integration.connection.WriteScope;
import com.opencop.core.sdk.business.policy.integration.connection.ConnectionWritePolicy;
import com.opencop.core.sdk.technical.gateway.db.FlywayGeoFeaturesPlaceholders;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.IOException;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** The write guard against the host's schema: who may write, and who waits for whom. */
@Timeout(30)
class JdbcConnectionWriteGuardIT {

  private static final UUID OTHER_INTEGRATION_ID =
      UUID.fromString("6f1c2a8e-3b4d-4e5f-9a0b-1c2d3e4f5a6b");
  private static final UUID MAPPER_ID = UUID.fromString("00000000-0000-4000-8000-000000000c10");
  private static final UUID ARCHIVIST = UUID.fromString("00000000-0000-4000-8000-000000000c20");
  private static final WriteScope SCOPE = WriteScope.records("fixture-sync");
  private static final WriteScope OTHER_SCOPE = WriteScope.records("fixture-other");
  // Long enough for a lock wait to show, short enough to keep the suite quick.
  private static final Duration STILL_WAITING = Duration.ofMillis(300);
  private static final Duration AWAIT = Duration.ofSeconds(10);

  private static EmbeddedPostgres postgres;
  private static DataSource dataSource;

  private final JdbcTemplate jdbc = new JdbcTemplate(dataSource);
  private final TransactionTemplate transactions =
      new TransactionTemplate(new DataSourceTransactionManager(dataSource));
  private final JdbcConnectionWriteGuard guard = new JdbcConnectionWriteGuard(jdbc);
  private final ExecutorService writers = Executors.newVirtualThreadPerTaskExecutor();
  private UUID sourceId;

  @BeforeAll
  static void startDatabase() throws IOException {
    postgres = EmbeddedPostgres.builder().start();
    dataSource = postgres.getPostgresDatabase();
    Flyway.configure()
        .dataSource(dataSource)
        .locations("classpath:db/migration")
        .placeholders(FlywayGeoFeaturesPlaceholders.defaultPlaceholders())
        .load()
        .migrate();
  }

  @AfterAll
  static void stopDatabase() throws IOException {
    postgres.close();
  }

  @BeforeEach
  void aLiveConnection() {
    NativeIntegrationFixture.seed(jdbc);
    jdbc.update(
        """
        INSERT INTO config.integration (id, name, description) VALUES (?, 'Other', 'Other')
        ON CONFLICT (id) DO NOTHING
        """,
        OTHER_INTEGRATION_ID);
    jdbc.update(
        """
        INSERT INTO config.integration_connection_schema (integration_id, schema_version)
        VALUES (?, 1), (?, 2) ON CONFLICT DO NOTHING
        """,
        OTHER_INTEGRATION_ID,
        NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId());
    jdbc.update(
        """
        INSERT INTO profiles.mapper (id, qualifier, integration_id)
        VALUES (?, 'INGRESS'::profiles.mapper_qualifier, ?) ON CONFLICT DO NOTHING
        """,
        MAPPER_ID,
        NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId());
    jdbc.update(
        """
        INSERT INTO profiles.data_mapper
          (id, version, name, description, editable, mapper, archived)
        VALUES (?, 1, 'Guard fixture', 'Fixture', false, CAST('null' AS jsonb), false)
        ON CONFLICT DO NOTHING
        """,
        MAPPER_ID);
    jdbc.update(
        """
        INSERT INTO opencop_user (id, idp_user_id, idp_username, idp_issuer, username)
        VALUES (?, ?, ?, 'issuer', ?) ON CONFLICT DO NOTHING
        """,
        ARCHIVIST,
        ARCHIVIST.toString(),
        ARCHIVIST.toString(),
        ARCHIVIST.toString());
    sourceId = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO profiles.data_source
          (id, name, ingress_mapper_id, connection_spec, integration_id,
           connection_schema_version)
        VALUES (?, ?, ?, CAST('{}' AS jsonb), ?, ?)
        """,
        sourceId,
        "Guard fixture " + sourceId,
        MAPPER_ID,
        NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId(),
        NativeIntegrationFixture.CONNECTION_SCHEMA.schemaVersion());
  }

  @AfterEach
  void stopWriters() {
    writers.shutdownNow();
  }

  @Test
  void aLiveConnectionBoundToTheWritersIntegrationIsGranted() {
    assertThat(holdNow(sourceId)).isEqualTo(ConnectionWriteAccess.GRANTED);
  }

  @Test
  void anArchivedConnectionIsRefusedAsDeleted() {
    archive();

    assertThat(holdNow(sourceId))
        .isEqualTo(new ConnectionWriteAccess.Refused(ConnectionRefusal.DELETED));
  }

  @Test
  void aConnectionThatDoesNotExistIsRefusedAsDeleted() {
    assertThat(holdNow(UUID.randomUUID()))
        .isEqualTo(new ConnectionWriteAccess.Refused(ConnectionRefusal.DELETED));
  }

  @Test
  void aConnectionMovedToAnotherIntegrationIsRefusedAsRebound() {
    moveTo(OTHER_INTEGRATION_ID, 1);

    assertThat(holdNow(sourceId))
        .isEqualTo(new ConnectionWriteAccess.Refused(ConnectionRefusal.REBOUND));
  }

  @Test
  void anotherSchemaVersionOfTheWritersIntegrationIsStillGranted() {
    moveTo(NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId(), 2);

    assertThat(holdNow(sourceId)).isEqualTo(ConnectionWriteAccess.GRANTED);
  }

  @Test
  void aScopedWriteToARefusedConnectionIsRefusedTheSameWay() {
    archive();

    ConnectionWriteAccess access = transactions.execute(_ -> accessOf(guard.hold(sourceId, SCOPE)));

    assertThat(access).isEqualTo(new ConnectionWriteAccess.Refused(ConnectionRefusal.DELETED));
  }

  @Test
  void twoWritesHoldTheConnectionAtTheSameTime() throws Exception {
    var first = holdingUntilReleased(() -> accessOf(guard.hold(sourceId)));

    assertThat(holdNow(sourceId)).isEqualTo(ConnectionWriteAccess.GRANTED);
    first.release();
    assertThat(first.access()).isEqualTo(ConnectionWriteAccess.GRANTED);
  }

  @Test
  void anArchiveWaitsForEveryWriteInFlightThenLaterWritesAreRefused() throws Exception {
    var first = holdingUntilReleased(() -> accessOf(guard.hold(sourceId)));
    var second = holdingUntilReleased(() -> accessOf(guard.hold(sourceId, SCOPE)));

    var archived = writers.submit(this::archiveAsCoreDoes);

    assertThat(stillWaiting(archived)).isTrue();
    first.release();
    assertThat(stillWaiting(archived)).isTrue();
    second.release();
    archived.get(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
    assertThat(holdNow(sourceId))
        .isEqualTo(new ConnectionWriteAccess.Refused(ConnectionRefusal.DELETED));
  }

  @Test
  void anIntegrationMoveWaitsForTheWritesInFlightThenLaterWritesAreRefused() throws Exception {
    var write = holdingUntilReleased(() -> accessOf(guard.hold(sourceId)));

    var moved = writers.submit(() -> moveAsCoreDoes(OTHER_INTEGRATION_ID, 1));

    assertThat(stillWaiting(moved)).isTrue();
    write.release();
    moved.get(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
    assertThat(holdNow(sourceId))
        .isEqualTo(new ConnectionWriteAccess.Refused(ConnectionRefusal.REBOUND));
  }

  @Test
  void writesToTheSameScopeRunOneAtATime() throws Exception {
    var first = holdingUntilReleased(() -> accessOf(guard.hold(sourceId, SCOPE)));

    var second =
        writers.submit(() -> transactions.execute(_ -> accessOf(guard.hold(sourceId, SCOPE))));

    assertThat(stillWaiting(second)).isTrue();
    first.release();
    assertThat(second.get(AWAIT.toMillis(), TimeUnit.MILLISECONDS))
        .isEqualTo(ConnectionWriteAccess.GRANTED);
  }

  @Test
  void writesToDifferentScopesDoNotWaitForEachOther() throws Exception {
    var first = holdingUntilReleased(() -> accessOf(guard.hold(sourceId, SCOPE)));

    var other =
        writers.submit(
            () -> transactions.execute(_ -> accessOf(guard.hold(sourceId, OTHER_SCOPE))));

    assertThat(other.get(AWAIT.toMillis(), TimeUnit.MILLISECONDS))
        .isEqualTo(ConnectionWriteAccess.GRANTED);
    first.release();
  }

  @Test
  void aHoldOutsideATransactionIsABug() {
    assertThatThrownBy(() -> guard.hold(sourceId)).isInstanceOf(IllegalStateException.class);
  }

  private ConnectionWriteAccess holdNow(UUID source) {
    return transactions.execute(_ -> accessOf(guard.hold(source)));
  }

  /** Whether a write of the connection's own integration may go ahead, given what was held. */
  private static ConnectionWriteAccess accessOf(Optional<HeldConnection> held) {
    return ConnectionWritePolicy.access(
        held, NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId());
  }

  /** A write holding the connection in its transaction until released, on a thread of its own. */
  private HeldWrite holdingUntilReleased(Supplier<ConnectionWriteAccess> hold) throws Exception {
    var held = new CompletableFuture<ConnectionWriteAccess>();
    var release = new CountDownLatch(1);
    var ended =
        writers.submit(
            () ->
                transactions.execute(
                    _ -> {
                      held.complete(hold.get());
                      awaitQuietly(release);
                      return null;
                    }));
    return new HeldWrite(held.get(AWAIT.toMillis(), TimeUnit.MILLISECONDS), release, ended);
  }

  private record HeldWrite(
      ConnectionWriteAccess access, CountDownLatch releaseLatch, Future<?> ended) {

    void release() throws Exception {
      releaseLatch.countDown();
      ended.get(AWAIT.toMillis(), TimeUnit.MILLISECONDS);
    }
  }

  private static boolean stillWaiting(Future<?> work) throws InterruptedException {
    Thread.sleep(STILL_WAITING);
    return !work.isDone();
  }

  private static void awaitQuietly(CountDownLatch latch) {
    try {
      latch.await();
    } catch (InterruptedException _) {
      Thread.currentThread().interrupt();
    }
  }

  /** Archives the connection as Core does: under its row lock, by an administrator. */
  private Void archiveAsCoreDoes() {
    return transactions.execute(
        _ -> {
          jdbc.queryForList(
              "SELECT id FROM profiles.data_source WHERE id = ? FOR UPDATE", sourceId);
          archive();
          return null;
        });
  }

  /** Moves the connection to another integration as Core does: under its row lock. */
  private Void moveAsCoreDoes(UUID integrationId, int schemaVersion) {
    return transactions.execute(
        _ -> {
          jdbc.queryForList(
              "SELECT id FROM profiles.data_source WHERE id = ? FOR UPDATE", sourceId);
          moveTo(integrationId, schemaVersion);
          return null;
        });
  }

  private void archive() {
    jdbc.update(
        "UPDATE profiles.data_source SET archived_at = now(), archived_by = ? WHERE id = ?",
        ARCHIVIST,
        sourceId);
  }

  private void moveTo(UUID integrationId, int schemaVersion) {
    jdbc.update(
        """
        UPDATE profiles.data_source SET integration_id = ?, connection_schema_version = ?
         WHERE id = ?
        """,
        integrationId,
        schemaVersion,
        sourceId);
  }
}
