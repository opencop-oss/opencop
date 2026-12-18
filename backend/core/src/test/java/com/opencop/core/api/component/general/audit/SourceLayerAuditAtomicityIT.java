// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.component.general.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.opencop.core.api.component.support.AbstractWebIT;
import com.opencop.core.api.component.support.FailAfterPersistRecorder;
import com.opencop.core.api.component.support.FailAfterPersistRecorderConfig;
import com.opencop.core.api.component.support.FullyQualifiedConfigurationContextInitializer;
import com.opencop.core.api.general.business.model.Caller;
import com.opencop.core.api.general.business.model.audit.AuditEntry.Operation;
import com.opencop.core.api.general.business.usecase.source.SourceLayerRelationshipUsecase;
import com.opencop.core.sdk.component.ComponentWebIT;
import com.opencop.core.sdk.model.iam.source.UpdateSourcePermissionsRequest;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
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
 * Linking a layer to a data source writes to two ledgers, so a failed audit write has to roll back
 * both rows <em>and</em> the link itself.
 *
 * <p>This is the case where "the change and its row commit together" is easiest to get wrong: the
 * second row is written after the first has already been inserted, so a failure there leaves the
 * widest window for a partial ledger.
 */
@ComponentWebIT(classes = ResourceAuditWebTestApplication.class)
@ContextConfiguration(initializers = FullyQualifiedConfigurationContextInitializer.class)
@Import(FailAfterPersistRecorderConfig.class)
class SourceLayerAuditAtomicityIT extends AbstractWebIT {

  private static final UUID ACTOR_ID = UUID.fromString("7b0e8400-e29b-41d4-a716-446655448001");
  // A read-only connection decodes with an ingress mapper.
  private static final UUID MAPPER_ID = UUID.fromString("7b0e8400-e29b-41d4-a716-446655448002");

  @Autowired private JdbcTemplate jdbcTemplate;
  @Autowired private SourceLayerRelationshipUsecase usecase;
  @Autowired private FailAfterPersistRecorder recorder;

  private final Caller actor = new Caller(ACTOR_ID, "Source Layer Actor", null, true);

  private UUID sourceId;
  private UUID layerId;

  @BeforeEach
  void setUp() {
    reset();
    jdbcTemplate.update(
        """
        INSERT INTO opencop_user (id, idp_user_id, idp_username, idp_issuer, username)
        VALUES (?, ?, ?, 'https://idp.example.test', ?)
        """,
        ACTOR_ID,
        "source-layer-audit-" + ACTOR_ID,
        "source-layer-audit-" + ACTOR_ID,
        "source-layer-audit-" + ACTOR_ID);
    sourceId = seedSource();
    layerId = seedLayer();
    recorder.resetObservations();
  }

  @AfterEach
  void tearDown() {
    reset();
  }

  /**
   * The source's row is written first. Failing on it must leave neither row and no link, which is
   * what proves the two ledgers share the caller's transaction rather than each owning one.
   */
  @Test
  void updateSourceLayers_whenTheFirstRowFails_rollsBackTheLinkAndBothLedgers() {
    recorder.failNext(Operation.LAYERS_CHANGED);

    assertThatThrownBy(() -> usecase.updateSourceLayers(sourceId, grantOwner(), actor))
        .isInstanceOf(IllegalStateException.class);

    assertThat(recorder.rowsVisibleBeforeFailure()).isEqualTo(1);
    assertThat(linkRows()).isZero();
    assertThat(rowsByActor()).isZero();
  }

  /**
   * The layer's row is written second, after the source's row is already in the table. Failing here
   * is the case a per-row transaction would leave half-recorded.
   */
  @Test
  void updateSourceLayers_whenTheSecondRowFails_alsoRollsBackTheFirstOne() {
    recorder.failNext(Operation.DATA_SOURCES_CHANGED);

    assertThatThrownBy(() -> usecase.updateSourceLayers(sourceId, grantOwner(), actor))
        .isInstanceOf(IllegalStateException.class);

    assertThat(linkRows()).isZero();
    assertThat(rowsByActor()).isZero();
  }

  @Test
  void updateSourceLayers_whenRecordingSucceeds_keepsTheLinkAndBothRows() {
    usecase.updateSourceLayers(sourceId, grantOwner(), actor);

    assertThat(linkRows()).isEqualTo(1);
    assertThat(rowsFor(sourceId, Operation.LAYERS_CHANGED)).isEqualTo(1);
    assertThat(rowsFor(layerId, Operation.DATA_SOURCES_CHANGED)).isEqualTo(1);
  }

  /** A re-saved dialog rewrites identical rows, which is not a change in either ledger. */
  @Test
  void updateSourceLayers_whenNothingMoved_recordsNoRowInEitherLedger() {
    usecase.updateSourceLayers(sourceId, grantOwner(), actor);
    var rowsAfterFirst = rowsByActor();

    usecase.updateSourceLayers(sourceId, grantOwner(), actor);

    assertThat(rowsByActor()).isEqualTo(rowsAfterFirst);
    // And the grant is still there: re-saving must not revoke what it re-sends.
    assertThat(linkRows()).isEqualTo(1);
  }

  /** {@code UpdateSourcePermissionsRequest} is {@code (viewers, admins, owners)}. */
  private UpdateSourcePermissionsRequest grantOwner() {
    return new UpdateSourcePermissionsRequest(Set.of(), Set.of(), Set.of(layerId));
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
        "atomic-source-" + id,
        """
        {"transport":{"type":"tcp","host":"h","port":1,
                      "security":{"type":"none"}}}
        """,
        NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId(),
        NativeIntegrationFixture.CONNECTION_SCHEMA.schemaVersion(),
        MAPPER_ID);
    return id;
  }

  private UUID seedLayer() {
    var id = UUID.randomUUID();
    jdbcTemplate.update(
        "INSERT INTO iam.layer (id, name, created_by) VALUES (?, ?, ?)",
        id,
        "atomic-source-layer-" + id,
        ACTOR_ID);
    return id;
  }

  private int linkRows() {
    return jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM iam.server_layer_access WHERE server_id = ?",
        Integer.class,
        sourceId);
  }

  private int rowsByActor() {
    return jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM audit.audit_history WHERE actor_user_id = ?",
        Integer.class,
        ACTOR_ID);
  }

  private int rowsFor(UUID entityId, Operation operation) {
    return jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM audit.audit_history WHERE entity_id = ? AND operation = ?",
        Integer.class,
        entityId,
        operation.name());
  }

  private void reset() {
    jdbcTemplate.update(
        "DELETE FROM audit.audit_history WHERE actor_user_id = ?"
            + " AND set_config('audit.maintenance', 'on', true) = 'on'",
        ACTOR_ID);
    jdbcTemplate.update("DELETE FROM iam.layer WHERE name LIKE 'atomic-source-layer-%'");
    jdbcTemplate.update("DELETE FROM profiles.data_source WHERE name LIKE 'atomic-source-%'");
    jdbcTemplate.update("DELETE FROM opencop_user WHERE id = ?", ACTOR_ID);
  }
}
