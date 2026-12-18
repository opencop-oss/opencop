// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.task;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.task.ConnectionTaskDispatch;
import com.opencop.core.sdk.business.model.integration.connection.task.PreparedTask;
import com.opencop.core.sdk.business.usecase.integration.connection.task.ConnectionTaskDispatcher;
import com.opencop.core.sdk.model.nudge.ConnectionTaskWakeup;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskRequest;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.TaskKind;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import com.opencop.core.sdk.technical.gateway.db.FlywayGeoFeaturesPlaceholders;
import com.opencop.core.sdk.technical.gateway.db.connection.JdbcConnectionWriteGuard;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler.Payload;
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
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/** Dispatching connection tasks against the host's schema, as Core and the Processor do. */
@Timeout(30)
class ConnectionTaskDispatcherIT {

  private static final UUID INTEGRATION_ID =
      NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId();
  private static final UUID OTHER_INTEGRATION_ID =
      UUID.fromString("6f1c2a8e-3b4d-4e5f-9a0b-1c2d3e4f5a6b");
  private static final UUID MAPPER_ID = UUID.fromString("00000000-0000-4000-8000-000000000c11");
  private static final UUID ARCHIVIST = UUID.fromString("00000000-0000-4000-8000-000000000c21");
  private static final Duration WAKE_WAIT = Duration.ofSeconds(2);
  private static final Duration NO_WAKE_WAIT = Duration.ofMillis(300);

  /** Work a stub task handler of the test integration runs. */
  private static final TaskKind<Payload> FETCH_FILE = StubTaskHandler.kind("fetch-file");

  private static EmbeddedPostgres postgres;
  private static DataSource dataSource;

  private final JdbcTemplate jdbc = new JdbcTemplate(dataSource);
  private final TransactionTemplate transactions =
      new TransactionTemplate(new DataSourceTransactionManager(dataSource));
  private final ConnectionTaskDispatcher dispatcher =
      new ConnectionTaskDispatcher(
          new JdbcConnectionTaskStore(
              jdbc,
              new JdbcConnectionWriteGuard(jdbc),
              new ConnectionTaskPayloads(new ObjectMapper()),
              transactions));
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
        VALUES (?, 1) ON CONFLICT DO NOTHING
        """,
        OTHER_INTEGRATION_ID);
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
        VALUES (?, 1, 'Task fixture', 'Fixture', false, CAST('null' AS jsonb), false)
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
        "Task fixture " + sourceId,
        MAPPER_ID,
        INTEGRATION_ID,
        NativeIntegrationFixture.CONNECTION_SCHEMA.schemaVersion());
  }

  @Test
  void aTaskIsStoredForTheIntegrationThatDispatchedItWithItsPayloadsFields() {
    var outcome = dispatch(new Payload("file-1", 2));

    assertThat(outcome).isEqualTo(ConnectionTaskDispatch.DISPATCHED);
    assertThat(
            jdbc.queryForMap(
                """
                SELECT integration_id, kind, dedupe_key, payload ->> 'n' AS n, state
                FROM profiles.connection_task WHERE source_id = ?
                """,
                sourceId))
        .containsAllEntriesOf(
            Map.of(
                "integration_id", INTEGRATION_ID,
                "kind", "fetch-file",
                "dedupe_key", "file-1",
                "n", "2",
                "state", "PENDING"));
  }

  @Test
  void theSameWorkDispatchedAgainWhilePendingAddsNothing() {
    dispatch(new Payload("file-1", 1));

    assertThat(dispatch(new Payload("file-1", 2)))
        .isEqualTo(ConnectionTaskDispatch.ALREADY_PENDING);
    assertThat(dispatch(new Payload("file-2", 1))).isEqualTo(ConnectionTaskDispatch.DISPATCHED);
    assertThat(storedKeys()).containsExactlyInAnyOrder("file-1", "file-2");
  }

  @Test
  void aConnectionArchivedOrGoneIsRefusedAsDeleted() {
    archive();

    assertThat(dispatch(new Payload("file-1", 1)))
        .isEqualTo(new ConnectionTaskDispatch.Refused(ConnectionRefusal.DELETED));
    assertThat(
            dispatcher.dispatch(
                UUID.randomUUID(),
                INTEGRATION_ID,
                ConnectionTaskRequest.of(FETCH_FILE, new Payload("file-1", 1))))
        .isEqualTo(new ConnectionTaskDispatch.Refused(ConnectionRefusal.DELETED));
    assertThat(storedKeys()).isEmpty();
  }

  @Test
  void anIntegrationTheConnectionIsNotBoundToIsRefusedAsRebound() {
    assertThat(
            dispatcher.dispatch(
                sourceId,
                OTHER_INTEGRATION_ID,
                ConnectionTaskRequest.of(FETCH_FILE, new Payload("file-1", 1))))
        .isEqualTo(new ConnectionTaskDispatch.Refused(ConnectionRefusal.REBOUND));
    assertThat(storedKeys()).isEmpty();
  }

  /** A batch's refused tasks leave the others stored, each answered in order. */
  @Test
  void aBatchIsStoredTogetherWithEachTaskAnsweredInOrder() {
    var archivedSource = sourceId;
    archive();
    aLiveConnection();

    var outcomes =
        dispatcher.dispatchAll(
            List.of(
                prepare(sourceId, INTEGRATION_ID, "file-1"),
                prepare(archivedSource, INTEGRATION_ID, "file-1"),
                prepare(sourceId, OTHER_INTEGRATION_ID, "file-2"),
                prepare(sourceId, INTEGRATION_ID, "file-1")));

    assertThat(outcomes)
        .containsExactly(
            ConnectionTaskDispatch.DISPATCHED,
            new ConnectionTaskDispatch.Refused(ConnectionRefusal.DELETED),
            new ConnectionTaskDispatch.Refused(ConnectionRefusal.REBOUND),
            ConnectionTaskDispatch.ALREADY_PENDING);
    assertThat(storedKeys()).containsExactly("file-1");
  }

  /** The limits are checked as a task is prepared, so its caller fails that work alone. */
  @Test
  void aPayloadOverTheHostsLimitIsRefusedBeforeAnythingIsStored() {
    var oversized = new Payload("x".repeat(ConnectionTasks.MAX_PAYLOAD_BYTES), 1);
    var request =
        ConnectionTaskRequest.of(TaskKind.of("big", Payload.class, _ -> "big"), oversized);

    assertThatIllegalArgumentException()
        .isThrownBy(() -> dispatcher.prepare(sourceId, INTEGRATION_ID, request))
        .withMessageContaining("payload");
    assertThat(storedKeys()).isEmpty();
  }

  @Test
  void aStoredTaskWakesTheConnectInstancesOnceCommittedAndAPendingOneDoesNot() throws Exception {
    try (var listener = dataSource.getConnection()) {
      listen(listener);

      dispatch(new Payload("file-1", 1));
      assertThat(notifications(listener, WAKE_WAIT))
          .extracting(PGNotification::getParameter)
          .containsExactly(sourceId.toString());

      dispatch(new Payload("file-1", 2));
      assertThat(notifications(listener, NO_WAKE_WAIT)).isEmpty();
    }
  }

  @Test
  void aTaskRolledBackWithItsCallersTransactionWakesNoOne() throws Exception {
    try (var listener = dataSource.getConnection()) {
      listen(listener);

      transactions.executeWithoutResult(
          status -> {
            dispatch(new Payload("file-1", 1));
            status.setRollbackOnly();
          });

      assertThat(notifications(listener, NO_WAKE_WAIT)).isEmpty();
      assertThat(storedKeys()).isEmpty();
    }
  }

  /** A task belongs to its integration: a move waits until the tasks are gone. */
  @Test
  void pendingTasksKeepTheConnectionOnItsIntegration() {
    dispatch(new Payload("file-1", 1));

    assertThatThrownBy(
            () ->
                jdbc.update(
                    """
                    UPDATE profiles.data_source
                       SET integration_id = ?, connection_schema_version = 1
                     WHERE id = ?
                    """,
                    OTHER_INTEGRATION_ID,
                    sourceId))
        .isInstanceOf(DataIntegrityViolationException.class);
  }

  private ConnectionTaskDispatch dispatch(Payload payload) {
    return dispatcher.dispatch(
        sourceId, INTEGRATION_ID, ConnectionTaskRequest.of(FETCH_FILE, payload));
  }

  private PreparedTask prepare(UUID source, UUID integrationId, String fileId) {
    return dispatcher.prepare(
        source, integrationId, ConnectionTaskRequest.of(FETCH_FILE, new Payload(fileId, 1)));
  }

  private List<String> storedKeys() {
    return jdbc.queryForList(
        "SELECT dedupe_key FROM profiles.connection_task WHERE source_id = ? ORDER BY created_at",
        String.class,
        sourceId);
  }

  private void archive() {
    jdbc.update(
        "UPDATE profiles.data_source SET archived_at = now(), archived_by = ? WHERE id = ?",
        ARCHIVIST,
        sourceId);
  }

  private static void listen(Connection listener) throws SQLException {
    try (var statement = listener.createStatement()) {
      statement.execute("LISTEN " + ConnectionTaskWakeup.CHANNEL);
    }
  }

  private static List<PGNotification> notifications(Connection listener, Duration wait)
      throws SQLException {
    var received = listener.unwrap(PGConnection.class).getNotifications((int) wait.toMillis());
    return received == null ? List.of() : Arrays.asList(received);
  }
}
