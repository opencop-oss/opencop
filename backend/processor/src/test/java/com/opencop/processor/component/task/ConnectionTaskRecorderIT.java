// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.component.task;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.business.model.integration.connection.task.PreparedTask;
import com.opencop.core.sdk.business.usecase.integration.connection.task.ConnectionTaskDispatcher;
import com.opencop.core.sdk.component.database.AbstractDatabaseIT;
import com.opencop.core.sdk.model.nudge.ConnectionTaskWakeup;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskRequest;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.TaskKind;
import com.opencop.core.sdk.technical.gateway.db.connection.JdbcConnectionWriteGuard;
import com.opencop.core.sdk.technical.gateway.db.task.ConnectionTaskPayloads;
import com.opencop.core.sdk.technical.gateway.db.task.JdbcConnectionTaskStore;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler.Payload;
import com.opencop.processor.business.usecase.task.ConnectionTaskRecorder;
import com.opencop.processor.component.support.ProcessorComponentTestDatabaseConfig;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.postgresql.PGConnection;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisReactiveAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisRepositoriesAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(
    webEnvironment = WebEnvironment.NONE,
    classes = ConnectionTaskRecorderIT.TestApplication.class)
class ConnectionTaskRecorderIT extends AbstractDatabaseIT {

  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000b01");
  private static final UUID ARCHIVED_SOURCE =
      UUID.fromString("00000000-0000-4000-8000-000000000b02");
  private static final UUID MAPPER_ID = UUID.fromString("00000000-0000-4000-8000-000000000b10");
  private static final UUID OTHER_INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-000000000b20");

  /** Work a stub task handler of the test integration runs. */
  private static final TaskKind<Payload> FETCH_FILE = StubTaskHandler.kind("fetch-file");

  @Autowired private JdbcTemplate jdbcTemplate;
  @Autowired private DataSource dataSource;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private PlatformTransactionManager transactionManager;

  private Connection listening;
  private ConnectionTaskRecorder recorder;

  @BeforeEach
  void setUp() throws SQLException {
    jdbcTemplate.update("DELETE FROM profiles.connection_task");
    jdbcTemplate.update("DELETE FROM profiles.data_source");
    jdbcTemplate.update("DELETE FROM profiles.data_mapper");
    jdbcTemplate.update("DELETE FROM profiles.mapper");
    NativeIntegrationFixture.seed(jdbcTemplate);
    jdbcTemplate.update(
        """
        INSERT INTO profiles.mapper (id, qualifier, integration_id)
        VALUES (?, 'INGRESS'::profiles.mapper_qualifier, ?)
        """,
        MAPPER_ID,
        NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId());
    jdbcTemplate.update(
        """
        INSERT INTO profiles.data_mapper
          (id, version, name, description, editable, mapper, archived)
        VALUES (?, 1, 'Task fixture', 'Fixture', false, CAST('null' AS jsonb), false)
        """,
        MAPPER_ID);
    recorder =
        new ConnectionTaskRecorder(
            new ConnectionTaskDispatcher(
                new JdbcConnectionTaskStore(
                    jdbcTemplate,
                    new JdbcConnectionWriteGuard(jdbcTemplate),
                    new ConnectionTaskPayloads(objectMapper),
                    new TransactionTemplate(transactionManager))));
    seedSource(SOURCE);
    seedSource(ARCHIVED_SOURCE);
    archive(ARCHIVED_SOURCE);
    listening = dataSource.getConnection();
    try (var statement = listening.createStatement()) {
      statement.execute("LISTEN \"" + ConnectionTaskWakeup.CHANNEL + "\"");
    }
  }

  @AfterEach
  void tearDown() throws SQLException {
    if (listening != null) {
      listening.close();
    }
  }

  @Test
  void storesTheBatchsTasksAndWakesTheirSourceOnce() throws SQLException {
    recorder.recordBatch(List.of(task(SOURCE, "file-1", 1), task(SOURCE, "file-2", 2)));

    assertThat(
            jdbcTemplate.queryForList(
                "SELECT dedupe_key, payload ->> 'n' AS n, state FROM profiles.connection_task"
                    + " WHERE source_id = ? ORDER BY dedupe_key",
                SOURCE))
        .extracting(row -> List.of(row.get("dedupe_key"), row.get("n"), row.get("state")))
        .containsExactly(List.of("file-1", "1", "PENDING"), List.of("file-2", "2", "PENDING"));
    assertThat(wakeUps()).containsExactly(SOURCE.toString());
  }

  @Test
  void aRedeliveredBatchAddsNoSecondTaskAndWakesNobody() throws SQLException {
    var batch = List.of(task(SOURCE, "file-1", 1));
    recorder.recordBatch(batch);
    wakeUps();

    recorder.recordBatch(batch);

    assertThat(taskCount(SOURCE)).isEqualTo(1);
    assertThat(wakeUps()).isEmpty();
  }

  @Test
  void aTaskForAnArchivedSourceIsDropped() throws SQLException {
    recorder.recordBatch(List.of(task(ARCHIVED_SOURCE, "file-1", 1)));

    assertThat(taskCount(ARCHIVED_SOURCE)).isZero();
    assertThat(wakeUps()).isEmpty();
  }

  @Test
  void aTaskFromAnotherIntegrationsMapperThanTheSourcesIsDropped() throws SQLException {
    recorder.recordBatch(
        recorder.mapped(
            SOURCE,
            OTHER_INTEGRATION_ID,
            List.of(ConnectionTaskRequest.of(FETCH_FILE, new Payload("file-1", 1)))));

    assertThat(taskCount(SOURCE)).isZero();
    assertThat(wakeUps()).isEmpty();
  }

  /** A task the source's mapper of Native asked for, as the recorder prepares it. */
  private PreparedTask task(UUID sourceId, String fileId, int n) {
    return recorder
        .mapped(
            sourceId,
            NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId(),
            List.of(ConnectionTaskRequest.of(FETCH_FILE, new Payload(fileId, n))))
        .getFirst();
  }

  private int taskCount(UUID sourceId) {
    return jdbcTemplate.queryForObject(
        "SELECT count(*) FROM profiles.connection_task WHERE source_id = ?",
        Integer.class,
        sourceId);
  }

  /** The wake-ups delivered so far, read off the listening connection. */
  private List<String> wakeUps() throws SQLException {
    try (var statement = listening.createStatement()) {
      statement.execute("SELECT 1");
    }
    var received = new ArrayList<String>();
    var notifications = listening.unwrap(PGConnection.class).getNotifications();
    if (notifications != null) {
      for (var notification : notifications) {
        received.add(notification.getParameter());
      }
    }
    return received;
  }

  /** Archives a source as Core does, by an administrator. */
  private void archive(UUID sourceId) {
    var archivist = UUID.randomUUID();
    jdbcTemplate.update(
        """
        INSERT INTO opencop_user (id, idp_user_id, idp_username, idp_issuer, username)
        VALUES (?, ?, ?, 'issuer', ?)
        """,
        archivist,
        archivist.toString(),
        archivist.toString(),
        archivist.toString());
    jdbcTemplate.update(
        "UPDATE profiles.data_source SET archived_at = now(), archived_by = ? WHERE id = ?",
        archivist,
        sourceId);
  }

  private void seedSource(UUID sourceId) {
    jdbcTemplate.update(
        """
        INSERT INTO profiles.data_source
          (id, name, ingress_mapper_id, connection_spec, integration_id,
           connection_schema_version)
        VALUES (?, ?, ?, CAST('{}' AS jsonb), ?, ?)
        """,
        sourceId,
        "Task fixture source " + sourceId,
        MAPPER_ID,
        NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId(),
        NativeIntegrationFixture.CONNECTION_SCHEMA.schemaVersion());
  }

  @SpringBootConfiguration
  @EnableAutoConfiguration(
      exclude = {
        DataRedisAutoConfiguration.class,
        DataRedisReactiveAutoConfiguration.class,
        DataRedisRepositoriesAutoConfiguration.class
      })
  @Import(ProcessorComponentTestDatabaseConfig.class)
  static class TestApplication {

    @Bean
    ObjectMapper objectMapper() {
      return new ObjectMapper();
    }
  }
}
