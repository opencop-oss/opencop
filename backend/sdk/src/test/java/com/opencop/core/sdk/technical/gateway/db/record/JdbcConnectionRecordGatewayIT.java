// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.record;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExpectedRevision;
import com.opencop.core.sdk.business.model.integration.connection.extension.RecordLimits;
import com.opencop.core.sdk.business.model.integration.connection.extension.RecordScope;
import com.opencop.core.sdk.business.usecase.integration.connection.extension.ConnectionRecordStores;
import com.opencop.core.sdk.model.nudge.SocketReconciliationNudge;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionException;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionRecords;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionRecords;
import com.opencop.core.sdk.technical.gateway.db.FlywayGeoFeaturesPlaceholders;
import com.opencop.core.sdk.technical.gateway.db.connection.JdbcConnectionWriteGuard;
import com.opencop.core.sdk.technical.gateway.db.connection.PostgresNudgePublisher;
import com.opencop.core.sdk.technical.gateway.db.connection.TransactionalGuardedConnectionWrites;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.IOException;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.postgresql.PGConnection;
import org.postgresql.PGNotification;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/**
 * Extension records against the host's schema, as Core's extensions and Connect's tasks write them.
 */
@Timeout(30)
class JdbcConnectionRecordGatewayIT {

  private static final UUID INTEGRATION_ID =
      NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId();
  private static final UUID MAPPER_ID = UUID.fromString("00000000-0000-4000-8000-000000000d11");
  private static final UUID WRITER = UUID.fromString("00000000-0000-4000-8000-000000000d21");
  private static final String EXTENSION_ID = "sync";
  private static final String COLLECTION = "subscriptions";
  private static final String KEY = "alpha";
  private static final Map<String, Object> DOCUMENT = Map.of("role", "a");
  private static final Map<String, Object> CHANGED_DOCUMENT = Map.of("role", "b");
  private static final RecordLimits LIMITS = new RecordLimits(64, 2);
  private static final Duration NUDGE_WAIT = Duration.ofSeconds(2);
  private static final Duration NO_NUDGE_WAIT = Duration.ofMillis(300);

  private static EmbeddedPostgres postgres;
  private static DataSource dataSource;

  private final JdbcTemplate jdbc = new JdbcTemplate(dataSource);
  private final ObjectMapper objectMapper = new ObjectMapper();
  private final TransactionTemplate transactions =
      new TransactionTemplate(new DataSourceTransactionManager(dataSource));
  private final ConnectionRecordStores stores =
      new ConnectionRecordStores(
          new JdbcConnectionRecordGateway(new NamedParameterJdbcTemplate(jdbc), objectMapper),
          new TransactionalGuardedConnectionWrites(
              new JdbcConnectionWriteGuard(jdbc), transactions),
          LIMITS,
          new PostgresNudgePublisher(jdbc, objectMapper));
  private UUID sourceId;
  private WritableConnectionRecords records;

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
        INSERT INTO profiles.mapper (id, qualifier, integration_id)
        VALUES (?, 'INGRESS'::profiles.mapper_qualifier, ?) ON CONFLICT DO NOTHING
        """,
        MAPPER_ID,
        INTEGRATION_ID);
    jdbc.update(
        """
        INSERT INTO profiles.data_mapper
          (id, version, name, description, editable, mapper, archived)
        VALUES (?, 1, 'Records fixture', 'Fixture', false, CAST('null' AS jsonb), false)
        ON CONFLICT DO NOTHING
        """,
        MAPPER_ID);
    jdbc.update(
        """
        INSERT INTO opencop_user (id, idp_user_id, idp_username, idp_issuer, username)
        VALUES (?, ?, ?, 'issuer', ?) ON CONFLICT DO NOTHING
        """,
        WRITER,
        WRITER.toString(),
        WRITER.toString(),
        WRITER.toString());
    sourceId = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO profiles.data_source
          (id, name, ingress_mapper_id, connection_spec, integration_id,
           connection_schema_version)
        VALUES (?, ?, ?, CAST('{}' AS jsonb), ?, ?)
        """,
        sourceId,
        "Records fixture " + sourceId,
        MAPPER_ID,
        INTEGRATION_ID,
        NativeIntegrationFixture.CONNECTION_SCHEMA.schemaVersion());
    records =
        stores.forScope(
            new RecordScope(sourceId, INTEGRATION_ID, EXTENSION_ID), WRITER, RefusedForTest::new);
  }

  @Test
  void eachWriteStoresTheNextRevisionAsItsWriter() throws Exception {
    records.put(COLLECTION, KEY, DOCUMENT, ExpectedRevision.absent());

    var saved = records.put(COLLECTION, KEY, CHANGED_DOCUMENT, ExpectedRevision.of(1));

    assertThat(saved.revision()).isEqualTo(2);
    assertThat(saved.createdBy()).isEqualTo(WRITER);
    assertThat(saved.updatedBy()).isEqualTo(WRITER);
    assertThat(records.get(COLLECTION, KEY).orElseThrow().document()).isEqualTo(CHANGED_DOCUMENT);
  }

  @Test
  void aWriteAtAnotherRevisionIsARevisionConflictAndChangesNothing() throws Exception {
    records.put(COLLECTION, KEY, DOCUMENT, ExpectedRevision.absent());

    assertThatThrownBy(() -> records.put(COLLECTION, KEY, CHANGED_DOCUMENT, ExpectedRevision.of(2)))
        .isInstanceOfSatisfying(
            ConnectionExtensionException.class,
            refused -> assertThat(refused.code()).contains(ConnectionRecords.REVISION_CONFLICT));
    assertThat(records.get(COLLECTION, KEY).orElseThrow().revision()).isEqualTo(1);
  }

  @Test
  void aRecordPastTheHostsLimitsIsRefusedAndNotStored() throws Exception {
    records.put(COLLECTION, "one", Map.of("n", 1), ExpectedRevision.absent());
    records.put(COLLECTION, "two", Map.of("n", 2), ExpectedRevision.absent());

    assertThatThrownBy(
            () -> records.put(COLLECTION, "three", Map.of("n", 3), ExpectedRevision.absent()))
        .isInstanceOfSatisfying(
            ConnectionExtensionException.class,
            refused -> assertThat(refused.code()).contains(ConnectionRecords.LIMIT_EXCEEDED));
    assertThatThrownBy(
            () ->
                records.put(COLLECTION, "one", Map.of("n", "x".repeat(64)), ExpectedRevision.of(1)))
        .isInstanceOfSatisfying(
            ConnectionExtensionException.class,
            refused -> assertThat(refused.code()).contains(ConnectionRecords.LIMIT_EXCEEDED));
    assertThat(records.list(COLLECTION))
        .extracting(stored -> stored.key() + "@" + stored.revision())
        .containsExactlyInAnyOrder("one@1", "two@1");
  }

  @Test
  void aWriteToADeletedConnectionIsRefusedBeforeAnythingIsStored() {
    jdbc.update(
        "UPDATE profiles.data_source SET archived_at = now(), archived_by = ? WHERE id = ?",
        WRITER,
        sourceId);

    assertThatThrownBy(() -> records.put(COLLECTION, KEY, DOCUMENT, ExpectedRevision.any()))
        .isInstanceOfSatisfying(
            RefusedForTest.class,
            refused -> assertThat(refused.reason).isEqualTo(ConnectionRefusal.DELETED));
    assertThat(records.list(COLLECTION)).isEmpty();
  }

  /** Connect reconciles only for the extensions its on-connect actions read. */
  @Test
  void aWriteNudgesConnectNamingItsExtensionOnceItCommits() throws Exception {
    try (var listener = dataSource.getConnection()) {
      listen(listener);

      transactions.executeWithoutResult(
          _ -> {
            put();
            assertThat(notifications(listener, NO_NUDGE_WAIT)).isEmpty();
          });

      assertThat(notifications(listener, NUDGE_WAIT))
          .extracting(PGNotification::getParameter)
          .map(payload -> objectMapper.readValue(payload, SocketReconciliationNudge.class))
          .containsExactly(SocketReconciliationNudge.recordsChanged(EXTENSION_ID));
    }
  }

  @Test
  void aWriteRolledBackWithItsCallersTransactionNudgesNoOne() throws Exception {
    try (var listener = dataSource.getConnection()) {
      listen(listener);

      transactions.executeWithoutResult(
          status -> {
            put();
            status.setRollbackOnly();
          });

      assertThat(notifications(listener, NO_NUDGE_WAIT)).isEmpty();
      assertThat(records.list(COLLECTION)).isEmpty();
    }
  }

  @Test
  void aRefusedWriteNudgesNoOne() throws Exception {
    records.put(COLLECTION, KEY, DOCUMENT, ExpectedRevision.absent());
    try (var listener = dataSource.getConnection()) {
      listen(listener);

      assertThatThrownBy(
              () -> records.put(COLLECTION, KEY, CHANGED_DOCUMENT, ExpectedRevision.absent()))
          .isInstanceOf(ConnectionExtensionException.class);

      assertThat(notifications(listener, NO_NUDGE_WAIT)).isEmpty();
    }
  }

  private void put() {
    try {
      records.put(COLLECTION, KEY, DOCUMENT, ExpectedRevision.absent());
    } catch (ConnectionExtensionException e) {
      throw new IllegalStateException(e);
    }
  }

  private static void listen(Connection listener) throws SQLException {
    try (var statement = listener.createStatement()) {
      statement.execute("LISTEN " + SocketReconciliationNudge.CHANNEL);
    }
  }

  private static List<PGNotification> notifications(Connection listener, Duration wait) {
    try {
      var received = listener.unwrap(PGConnection.class).getNotifications((int) wait.toMillis());
      return received == null ? List.of() : Arrays.asList(received);
    } catch (SQLException e) {
      throw new IllegalStateException(e);
    }
  }

  /** How this test's writer answers a write the host refused. */
  private static final class RefusedForTest extends RuntimeException {

    private final ConnectionRefusal reason;

    private RefusedForTest(ConnectionRefusal reason) {
      super(reason.name());
      this.reason = reason;
    }
  }
}
