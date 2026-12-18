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
import com.opencop.core.api.general.business.model.audit.AuditEntry.EntityType;
import com.opencop.core.api.general.business.model.audit.AuditEntry.Operation;
import com.opencop.core.api.general.business.model.audit.AuditEvent;
import com.opencop.core.api.general.business.model.connection.access.ReadAccess;
import com.opencop.core.api.general.business.model.connection.setup.ConnectionSetup;
import com.opencop.core.api.general.business.model.connection.setup.SetupPrefill;
import com.opencop.core.api.general.business.usecase.connection.DataSourceAuditProjection;
import com.opencop.core.api.general.business.usecase.connection.persistence.ConnectionSetupPersistence;
import com.opencop.core.sdk.business.model.integration.connection.settings.SettingsDocument;
import com.opencop.core.sdk.component.ComponentWebIT;
import com.opencop.core.sdk.integration.builtin.business.model.NativeConnectionSchema;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.connection.spec.security.NoSecurity;
import com.opencop.core.sdk.model.connection.spec.transport.TcpConfig;
import com.opencop.core.sdk.model.datasource.AccessMode;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ContextConfiguration;

/**
 * Proves the callback {@code ReplaceConnectionSetupUsecase} hands to {@link
 * ConnectionSetupPersistence} really runs inside the replacement's transaction.
 *
 * <p>The use case records {@code SETUP_REPLACED} from that callback precisely so the row and the
 * stored setup cannot disagree. Every unit test of this path mocks the transaction manager, so the
 * guarantee itself was never exercised: the callback could have been running outside, and the row
 * would then survive a replacement that rolled back.
 */
@ComponentWebIT(classes = ResourceAuditWebTestApplication.class)
@ContextConfiguration(initializers = FullyQualifiedConfigurationContextInitializer.class)
@Import(FailAfterPersistRecorderConfig.class)
class ReplaceSetupAuditAtomicityIT extends AbstractWebIT {

  private static final UUID ACTOR_ID = UUID.fromString("7d0e8400-e29b-41d4-a716-44665544a001");
  private static final UUID MAPPER_ID = UUID.fromString("7d0e8400-e29b-41d4-a716-44665544a002");
  private static final UUID EXTRACTOR_ID = UUID.fromString("7d0e8400-e29b-41d4-a716-44665544a003");
  private static final String ORIGINAL_HOST = "original.example.test";
  private static final String REPLACED_HOST = "replaced.example.test";

  @Autowired private JdbcTemplate jdbcTemplate;
  @Autowired private ConnectionSetupPersistence persistence;
  @Autowired private FailAfterPersistRecorder recorder;
  @Autowired private DataSourceAuditProjection projection;

  private final Caller actor = new Caller(ACTOR_ID, "Replace Setup Actor", null, true);

  private UUID sourceId;

  @BeforeEach
  void setUp() {
    reset();
    jdbcTemplate.update(
        """
        INSERT INTO opencop_user (id, idp_user_id, idp_username, idp_issuer, username)
        VALUES (?, ?, ?, 'https://idp.example.test', ?)
        """,
        ACTOR_ID,
        "replace-setup-audit-" + ACTOR_ID,
        "replace-setup-audit-" + ACTOR_ID,
        "replace-setup-audit-" + ACTOR_ID);
    seedNativeConnectionSchema();
    sourceId = seedSource();
    recorder.resetObservations();
  }

  @AfterEach
  void tearDown() {
    reset();
  }

  @Test
  void replaceAndRestart_whenTheCallbackFails_rollsBackTheStoredSetupWithIt() {
    assertThatThrownBy(
            () ->
                persistence.replaceAndRestart(
                    sourceId,
                    replacementSetup(),
                    ACTOR_ID,
                    _ -> {
                      throw new IllegalStateException("induced failure inside the callback");
                    }))
        .isInstanceOf(IllegalStateException.class);

    // The setup write happens before the callback, so only a shared transaction undoes it.
    assertThat(storedHost()).isEqualTo(ORIGINAL_HOST);
  }

  @Test
  void replaceAndRestart_whenRecordingFailsAfterInsert_rollsBackTheSetupAndTheRow() {
    recorder.failNext(Operation.SETUP_REPLACED);

    assertThatThrownBy(
            () ->
                persistence.replaceAndRestart(
                    sourceId, replacementSetup(), ACTOR_ID, locked -> record(locked.name())))
        .isInstanceOf(IllegalStateException.class);

    assertThat(recorder.transactionActiveAtInvocation()).isTrue();
    assertThat(recorder.rowsVisibleBeforeFailure()).isEqualTo(1);
    assertThat(storedHost()).isEqualTo(ORIGINAL_HOST);
    assertThat(rowsByActor()).isZero();
  }

  @Test
  void replaceAndRestart_whenRecordingSucceeds_keepsTheSetupAndTheRow() {
    persistence.replaceAndRestart(
        sourceId, replacementSetup(), ACTOR_ID, locked -> record(locked.name()));

    assertThat(storedHost()).isEqualTo(REPLACED_HOST);
    assertThat(rowsByActor()).isEqualTo(1);
    var change =
        jdbcTemplate.queryForObject(
            "SELECT change::text FROM audit.audit_history WHERE entity_id = ?",
            String.class,
            sourceId);
    // Field names only: no host, no credential, nothing the request supplied by value.
    assertThat(change)
        .contains("valuesOmitted")
        .doesNotContain(REPLACED_HOST)
        .doesNotContain(ORIGINAL_HOST);
  }

  /** What the use case records from inside the callback. */
  private void record(String name) {
    recorder.record(
        new AuditEvent(
            EntityType.DATA_SOURCE,
            sourceId,
            name,
            Operation.SETUP_REPLACED,
            actor,
            projection.setupReplaced(java.util.List.of("host", "access"), java.util.List.of()),
            AuditEvent.CURRENT_CHANGE_VERSION));
  }

  private ConnectionSetup replacementSetup() {
    return new ConnectionSetup(
        new ReadAccess(MAPPER_ID),
        NativeConnectionSchema.V1_REFERENCE,
        new ConnectionSpec(
            new TcpConfig(REPLACED_HOST, 9090, null, null, null, null, new NoSecurity())),
        SettingsDocument.empty(),
        new SetupPrefill(EXTRACTOR_ID, Map.of()),
        Optional.empty());
  }

  /**
   * The catalog rows the data source's schema reference points at. Reconciliation writes these at
   * startup, which this lean context does not run.
   */
  private void seedNativeConnectionSchema() {
    NativeIntegrationFixture.seed(jdbcTemplate);
    jdbcTemplate.update(
        "INSERT INTO profiles.mapper (id, qualifier) VALUES (?,"
            + " CAST('INGRESS' AS profiles.mapper_qualifier)) ON CONFLICT DO NOTHING",
        MAPPER_ID);
  }

  /** Disabled, so the replacement does not ask the orchestrator for a restart. */
  private UUID seedSource() {
    var id = UUID.randomUUID();
    jdbcTemplate.update(
        """
        INSERT INTO profiles.data_source (
          id, name, provider, connection_spec, enabled, integration_id,
          connection_schema_version, access, ingress_mapper_id)
        VALUES (?, ?, CAST('TCP' AS profiles.transport_kind), CAST(? AS jsonb), false, ?, ?,
                CAST(? AS profiles.access_mode), ?)
        """,
        id,
        "atomic-setup-" + id,
        """
        {"transport":{"type":"tcp","host":"%s","port":9090,
                      "security":{"type":"none"}}}
        """
            .formatted(ORIGINAL_HOST),
        NativeConnectionSchema.V1_REFERENCE.integrationId(),
        NativeConnectionSchema.V1_REFERENCE.schemaVersion(),
        AccessMode.READ.getAccess(),
        MAPPER_ID);
    return id;
  }

  private String storedHost() {
    return jdbcTemplate.queryForObject(
        "SELECT connection_spec -> 'transport' ->> 'host' FROM profiles.data_source WHERE id = ?",
        String.class,
        sourceId);
  }

  private int rowsByActor() {
    return jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM audit.audit_history WHERE actor_user_id = ?",
        Integer.class,
        ACTOR_ID);
  }

  /**
   * Removes only this suite's rows. Native stays: it is shared reference data that other suites'
   * connections bind to, and {@link NativeIntegrationFixture#seed} restores it idempotently.
   */
  private void reset() {
    jdbcTemplate.update(
        "DELETE FROM audit.audit_history WHERE actor_user_id = ?"
            + " AND set_config('audit.maintenance', 'on', true) = 'on'",
        ACTOR_ID);
    jdbcTemplate.update("DELETE FROM profiles.data_source WHERE name LIKE 'atomic-setup-%'");
    jdbcTemplate.update("DELETE FROM opencop_user WHERE id = ?", ACTOR_ID);
    jdbcTemplate.update("DELETE FROM profiles.mapper WHERE id = ?", MAPPER_ID);
  }
}
