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
import com.opencop.core.api.general.business.usecase.layer.CreateLayerUsecase;
import com.opencop.core.sdk.component.ComponentWebIT;
import com.opencop.core.sdk.technical.gateway.db.iam.LayerAccessScope;
import com.opencop.core.sdk.technical.gateway.db.iam.LayerRole;
import com.opencop.core.sdk.technical.security.OpenCopPrincipal;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ContextConfiguration;

/**
 * Proves a layer and its history row commit or roll back together, against a real database and with
 * the failure induced after the row was already written.
 *
 * <p>Creating a layer is the sharpest case: the layer, the creator's ownership and the initial
 * members were three transactions before they were collapsed into one, so a rollback has to undo
 * all of it or the ledger describes a layer that does not exist.
 */
@ComponentWebIT(classes = ResourceAuditWebTestApplication.class)
@ContextConfiguration(initializers = FullyQualifiedConfigurationContextInitializer.class)
@Import(FailAfterPersistRecorderConfig.class)
class LayerAuditAtomicityIT extends AbstractWebIT {

  private static final UUID CREATOR_ID = UUID.fromString("7a0e8400-e29b-41d4-a716-446655447001");
  private static final UUID INVITEE_ID = UUID.fromString("7a0e8400-e29b-41d4-a716-446655447002");

  @Autowired private JdbcTemplate jdbcTemplate;
  @Autowired private CreateLayerUsecase createLayer;
  @Autowired private FailAfterPersistRecorder recorder;

  private final OpenCopPrincipal creator =
      new OpenCopPrincipal(
              CREATOR_ID,
              "http://localhost/layer-audit-issuer",
              "layer-audit-idp-creator",
              "layer-audit-subject-creator",
              new OpenCopPrincipal.Profile("layer-audit-creator", null, null, null, null, false),
              0,
              Instant.parse("2026-10-14T08:00:00Z"))
          .withRequestCurrentGlobalAdministrator(true);

  @BeforeEach
  void setUp() {
    reset();
    for (var id : new UUID[] {CREATOR_ID, INVITEE_ID}) {
      jdbcTemplate.update(
          """
          INSERT INTO opencop_user (id, idp_user_id, idp_username, idp_issuer, username)
          VALUES (?, ?, ?, 'https://idp.example.test', ?)
          """,
          id,
          "layer-audit-" + id,
          "layer-audit-" + id,
          "layer-audit-" + id);
    }
    recorder.resetObservations();
  }

  @AfterEach
  void tearDown() {
    reset();
  }

  @Test
  void create_whenRecordingFailsAfterInsert_rollsBackTheLayerItsOwnerAndTheRow() {
    var name = "atomic-layer-" + UUID.randomUUID();
    recorder.failNext(Operation.CREATE);

    assertThatThrownBy(
            () ->
                createLayer.create(
                    name, LayerAccessScope.PRIVATE, Map.of(INVITEE_ID, LayerRole.MEMBER), creator))
        .isInstanceOf(IllegalStateException.class);

    // The row reached the database before the failure, so only a rollback can remove it again.
    assertThat(recorder.transactionActiveAtInvocation()).isTrue();
    assertThat(recorder.rowsVisibleBeforeFailure()).isEqualTo(1);
    assertThat(layersNamed(name)).isZero();
    assertThat(membershipRows()).isZero();
    assertThat(rowsByActor()).isZero();
  }

  @Test
  void create_whenRecordingSucceeds_keepsTheLayerAndItsRow() {
    var name = "atomic-layer-" + UUID.randomUUID();

    var layer =
        createLayer.create(
            name, LayerAccessScope.PRIVATE, Map.of(INVITEE_ID, LayerRole.MEMBER), creator);

    assertThat(layersNamed(name)).isEqualTo(1);
    assertThat(rowsByActor()).isEqualTo(1);
    var change =
        jdbcTemplate.queryForObject(
            "SELECT change::text FROM audit.audit_history WHERE entity_id = ?",
            String.class,
            layer.getId());
    // Both members are in the one row, because one create is one act.
    assertThat(change).contains(CREATOR_ID.toString()).contains(INVITEE_ID.toString());
  }

  private int layersNamed(String name) {
    return jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM iam.layer WHERE name = ?", Integer.class, name);
  }

  private int membershipRows() {
    return jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM iam.layer_member WHERE user_id IN (?, ?)",
        Integer.class,
        CREATOR_ID,
        INVITEE_ID);
  }

  private int rowsByActor() {
    return jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM audit.audit_history WHERE actor_user_id = ?",
        Integer.class,
        CREATOR_ID);
  }

  private void reset() {
    jdbcTemplate.update(
        "DELETE FROM audit.audit_history WHERE actor_user_id = ?"
            + " AND set_config('audit.maintenance', 'on', true) = 'on'",
        CREATOR_ID);
    jdbcTemplate.update("DELETE FROM iam.layer WHERE name LIKE 'atomic-layer-%'");
    jdbcTemplate.update("DELETE FROM opencop_user WHERE id IN (?, ?)", CREATOR_ID, INVITEE_ID);
  }
}
