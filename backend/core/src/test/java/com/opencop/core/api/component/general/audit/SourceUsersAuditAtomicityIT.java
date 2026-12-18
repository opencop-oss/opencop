// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.component.general.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.opencop.core.api.component.support.AbstractWebIT;
import com.opencop.core.api.component.support.FailAfterPersistRecorder;
import com.opencop.core.api.component.support.FailAfterPersistRecorderConfig;
import com.opencop.core.api.component.support.FullyQualifiedConfigurationContextInitializer;
import com.opencop.core.api.general.business.model.audit.AuditEntry.Operation;
import com.opencop.core.api.general.business.usecase.source.SourceUsersUsecase;
import com.opencop.core.sdk.component.ComponentWebIT;
import com.opencop.core.sdk.model.iam.source.UpdateSourcePermissionsRequest;
import com.opencop.core.sdk.technical.security.OpenCopPrincipal;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ContextConfiguration;

/**
 * A source's user permissions and their history row commit or roll back together, and re-saving the
 * same permissions changes neither.
 *
 * <p>The re-save case is the one that matters: this use case reads the permission set before the
 * write so it can record what actually moved, which leaves the rows it read managed by the
 * persistence context. A writer that deletes and re-inserts instead of moving the role in place
 * then loses the grant, because Hibernate orders inserts before deletes within one flush.
 */
@ComponentWebIT(classes = ResourceAuditWebTestApplication.class)
@ContextConfiguration(initializers = FullyQualifiedConfigurationContextInitializer.class)
@Import(FailAfterPersistRecorderConfig.class)
class SourceUsersAuditAtomicityIT extends AbstractWebIT {

  private static final UUID ACTOR_ID = UUID.fromString("7e0e8400-e29b-41d4-a716-44665544b001");
  private static final UUID HOLDER_ID = UUID.fromString("7e0e8400-e29b-41d4-a716-44665544b002");
  // A read-only connection decodes with an ingress mapper.
  private static final UUID MAPPER_ID = UUID.fromString("7e0e8400-e29b-41d4-a716-44665544b003");

  @Autowired private JdbcTemplate jdbcTemplate;
  @Autowired private SourceUsersUsecase usecase;
  @Autowired private FailAfterPersistRecorder recorder;

  private final OpenCopPrincipal actor =
      new OpenCopPrincipal(
              ACTOR_ID,
              "http://localhost/source-users-audit-issuer",
              "source-users-audit-idp",
              "source-users-audit-subject",
              new OpenCopPrincipal.Profile("source-users-actor", null, null, null, null, false),
              0,
              Instant.parse("2026-10-14T08:00:00Z"))
          .withRequestCurrentGlobalAdministrator(true);

  private UUID sourceId;

  @BeforeEach
  void setUp() {
    reset();
    for (var id : new UUID[] {ACTOR_ID, HOLDER_ID}) {
      jdbcTemplate.update(
          """
          INSERT INTO opencop_user (id, idp_user_id, idp_username, idp_issuer, username)
          VALUES (?, ?, ?, 'https://idp.example.test', ?)
          """,
          id,
          "source-users-audit-" + id,
          "source-users-audit-" + id,
          "source-users-audit-" + id);
    }
    sourceId = seedSource();
    recorder.resetObservations();
  }

  @AfterEach
  void tearDown() {
    reset();
  }

  @Test
  void updateUsers_whenRecordingFailsAfterInsert_rollsBackTheGrantAndTheRow() {
    recorder.failNext(Operation.MEMBERS_CHANGED);

    assertThatThrownBy(() -> usecase.updateUsers(sourceId, grantViewer(), actor))
        .isInstanceOf(IllegalStateException.class);

    assertThat(recorder.rowsVisibleBeforeFailure()).isEqualTo(1);
    assertThat(grantedRole()).isNull();
    assertThat(rowsByActor()).isZero();
  }

  @Test
  void updateUsers_whenRecordingSucceeds_keepsTheGrantAndTheRow() {
    usecase.updateUsers(sourceId, grantViewer(), actor);

    assertThat(grantedRole()).isEqualTo("VIEWER");
    assertThat(rowsByActor()).isEqualTo(1);
  }

  /**
   * Re-saving an unchanged dialog must leave the grant alone and add no row. This is the case that
   * silently revoked access when the writer deleted the row before re-inserting it.
   */
  @Test
  void updateUsers_whenTheSameRoleIsSavedAgain_keepsTheGrantAndRecordsNoRow() {
    usecase.updateUsers(sourceId, grantViewer(), actor);
    var rowsAfterFirst = rowsByActor();

    usecase.updateUsers(sourceId, grantViewer(), actor);

    assertThat(grantedRole()).isEqualTo("VIEWER");
    assertThat(rowsByActor()).isEqualTo(rowsAfterFirst);
  }

  /** A real promotion still moves the role, and records exactly one row for it. */
  @Test
  void updateUsers_whenTheRoleMoves_updatesTheGrantInPlaceAndRecordsIt() {
    usecase.updateUsers(sourceId, grantViewer(), actor);
    var rowsAfterFirst = rowsByActor();

    usecase.updateUsers(
        sourceId, new UpdateSourcePermissionsRequest(Set.of(), Set.of(), Set.of(HOLDER_ID)), actor);

    assertThat(grantedRole()).isEqualTo("OWNER");
    assertThat(rowsByActor()).isEqualTo(rowsAfterFirst + 1);
  }

  /** {@code UpdateSourcePermissionsRequest} is {@code (viewers, admins, owners)}. */
  private UpdateSourcePermissionsRequest grantViewer() {
    return new UpdateSourcePermissionsRequest(Set.of(HOLDER_ID), Set.of(), Set.of());
  }

  private UUID seedSource() {
    var id = UUID.randomUUID();
    NativeIntegrationFixture.seed(jdbcTemplate);
    jdbcTemplate.update(
        "INSERT INTO profiles.mapper (id, qualifier) VALUES (?,"
            + " CAST('INGRESS' AS profiles.mapper_qualifier)) ON CONFLICT DO NOTHING",
        MAPPER_ID);
    jdbcTemplate.update(
        """
        INSERT INTO profiles.data_source
          (id, name, provider, connection_spec, enabled, integration_id, connection_schema_version,
           ingress_mapper_id)
        VALUES (?, ?, CAST('TCP' AS profiles.transport_kind), CAST(? AS jsonb), true, ?, ?, ?)
        """,
        id,
        "atomic-users-" + id,
        """
        {"transport":{"type":"tcp","host":"h","port":1,
                      "security":{"type":"none"}}}
        """,
        NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId(),
        NativeIntegrationFixture.CONNECTION_SCHEMA.schemaVersion(),
        MAPPER_ID);
    return id;
  }

  private String grantedRole() {
    var roles =
        jdbcTemplate.queryForList(
            "SELECT role::text FROM iam.server_user_access WHERE server_id = ? AND user_id = ?",
            String.class,
            sourceId,
            HOLDER_ID);
    return roles.isEmpty() ? null : roles.getFirst();
  }

  private int rowsByActor() {
    return jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM audit.audit_history WHERE actor_user_id = ?",
        Integer.class,
        ACTOR_ID);
  }

  private void reset() {
    jdbcTemplate.update(
        "DELETE FROM audit.audit_history WHERE actor_user_id = ?"
            + " AND set_config('audit.maintenance', 'on', true) = 'on'",
        ACTOR_ID);
    jdbcTemplate.update("DELETE FROM profiles.data_source WHERE name LIKE 'atomic-users-%'");
    jdbcTemplate.update("DELETE FROM opencop_user WHERE id IN (?, ?)", ACTOR_ID, HOLDER_ID);
  }
}
