// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.component.general.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.opencop.core.api.component.support.AbstractWebIT;
import com.opencop.core.api.component.support.FailAfterPersistRecorder;
import com.opencop.core.api.component.support.FailAfterPersistRecorderConfig;
import com.opencop.core.api.component.support.FullyQualifiedConfigurationContextInitializer;
import com.opencop.core.api.general.business.model.Caller;
import com.opencop.core.api.general.business.model.audit.AuditEntry;
import com.opencop.core.api.general.business.model.audit.AuditEntry.EntityType;
import com.opencop.core.api.general.business.model.audit.AuditEntry.Operation;
import com.opencop.core.api.general.business.model.audit.AuditEvent;
import com.opencop.core.api.general.business.model.audit.AuditQuery;
import com.opencop.core.api.general.business.model.objectgroup.ObjectGroupCreation;
import com.opencop.core.api.general.business.service.ConnectionArchiveLifecycleService;
import com.opencop.core.api.general.business.usecase.connection.DataSourceAuditProjection;
import com.opencop.core.api.general.business.usecase.objectgroup.ConnectionObjectGroupsUsecase;
import com.opencop.core.api.general.ports.gateway.connection.ConnectionMetadataGateway;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupGateway;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupRecordPublisher;
import com.opencop.core.api.general.technical.gateway.db.audit.JpaAuditHistoryStore;
import com.opencop.core.sdk.component.ComponentWebIT;
import com.opencop.core.sdk.integration.builtin.business.model.NativeConnectionSchema;
import com.opencop.core.sdk.model.datasource.AccessMode;
import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.core.sdk.technical.gateway.db.connection.JdbcConnectionWriteGuard;
import com.opencop.core.sdk.technical.gateway.db.connection.TransactionalGuardedConnectionWrites;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Proves a data source's archive and its history row commit or roll back together.
 *
 * <p>This path writes through a {@code TransactionTemplate} rather than a {@code @Transactional}
 * method, and every unit test of it mocks the transaction manager — so whether the callback really
 * is one transaction was never exercised. Everything irreversible (the Kafka DELETED publish, the
 * Vault deletes) happens before the callback, which is why only the callback is under test here.
 */
@ComponentWebIT(classes = ResourceAuditWebTestApplication.class)
@ContextConfiguration(initializers = FullyQualifiedConfigurationContextInitializer.class)
@Import(FailAfterPersistRecorderConfig.class)
class DataSourceAuditAtomicityIT extends AbstractWebIT {

  private static final UUID ACTOR_ID = UUID.fromString("7c0e8400-e29b-41d4-a716-446655449001");
  // A read-only connection decodes with an ingress mapper.
  private static final UUID MAPPER_ID = UUID.fromString("7c0e8400-e29b-41d4-a716-446655449002");
  private static final String KEY = "alpha";
  private static final String NAME = "Alpha";
  private static final String RENAMED = "Alpha team";
  private static final ObjectGroup ALPHA =
      new ObjectGroup(
          UUID.fromString("7d0e8400-e29b-41d4-a716-44665544b002"),
          KEY,
          NAME,
          ObjectGroupState.ACTIVE,
          true);
  private static final ObjectGroup ALPHA_RENAMED =
      new ObjectGroup(ALPHA.id(), KEY, RENAMED, ObjectGroupState.ACTIVE, true);
  private static final ObjectGroup ALPHA_RETIRED =
      new ObjectGroup(ALPHA.id(), KEY, RENAMED, ObjectGroupState.RETIRED, true);
  private static final int MAX_GROUPS = 10;

  @Autowired private JdbcTemplate jdbcTemplate;
  @Autowired private ConnectionArchiveLifecycleService archiveLifecycle;
  @Autowired private FailAfterPersistRecorder recorder;
  @Autowired private DataSourceAuditProjection projection;
  @Autowired private JpaAuditHistoryStore history;
  @Autowired private ConnectionMetadataGateway connections;
  @Autowired private PlatformTransactionManager transactionManager;

  private final Caller actor = new Caller(ACTOR_ID, "Archive Actor", null, true);

  private final ObjectGroupGateway groups = mock(ObjectGroupGateway.class);
  private final ObjectGroupRecordPublisher groupRecords = mock(ObjectGroupRecordPublisher.class);

  private UUID sourceId;
  private UUID groupSourceId;
  private ConnectionObjectGroupsUsecase objectGroups;

  @BeforeEach
  void setUp() {
    reset();
    jdbcTemplate.update(
        """
        INSERT INTO opencop_user (id, idp_user_id, idp_username, idp_issuer, username)
        VALUES (?, ?, ?, 'https://idp.example.test', ?)
        """,
        ACTOR_ID,
        "data-source-audit-" + ACTOR_ID,
        "data-source-audit-" + ACTOR_ID,
        "data-source-audit-" + ACTOR_ID);
    sourceId = seedSource();
    groupSourceId = seedIntegratedSource();
    // The groups themselves are stubbed: how they are stored is the connection extension tests'
    // concern; this proves where their audit entries land.
    objectGroups =
        new ConnectionObjectGroupsUsecase(
            groupSourceId,
            NativeConnectionSchema.V1_REFERENCE,
            actor,
            groups,
            new TransactionalGuardedConnectionWrites(
                new JdbcConnectionWriteGuard(jdbcTemplate),
                new TransactionTemplate(transactionManager)),
            connections,
            MAX_GROUPS,
            groupRecords,
            recorder,
            projection);
    recorder.resetObservations();
  }

  @AfterEach
  void tearDown() {
    reset();
  }

  @Test
  void archive_whenRecordingFailsAfterInsert_leavesTheSourceActiveAndNoRow() {
    recorder.failNext(Operation.ARCHIVE);

    assertThatThrownBy(() -> archiveLifecycle.archive(sourceId, actor))
        .isInstanceOf(IllegalStateException.class);

    // The callback really is one transaction: the row was in the table before the failure, and
    // rolling it back took the archive with it.
    assertThat(recorder.transactionActiveAtInvocation()).isTrue();
    assertThat(recorder.rowsVisibleBeforeFailure()).isEqualTo(1);
    assertThat(archivedAt()).isNull();
    assertThat(rowsByActor()).isZero();
  }

  @Test
  void archive_whenRecordingSucceeds_archivesTheSourceAndKeepsTheRow() {
    archiveLifecycle.archive(sourceId, actor);

    assertThat(archivedAt()).isNotNull();
    assertThat(rowsByActor()).isEqualTo(1);
    var change =
        jdbcTemplate.queryForObject(
            "SELECT change::text FROM audit.audit_history WHERE entity_id = ?",
            String.class,
            sourceId);
    // The archive moves no field, so the row carries the transport the source ran on.
    assertThat(change).contains("transportKind").contains("TCP");
  }

  @Test
  void objectGroups_eachChangeIsListedWithTheSourcesOtherChangesNewestFirst() throws Exception {
    recordSourceCreated();
    when(groups.find(groupSourceId, KEY)).thenReturn(Optional.empty());
    when(groups.count(groupSourceId)).thenReturn(0L);
    when(groups.create(groupSourceId, KEY, NAME, true, ACTOR_ID)).thenReturn(ALPHA);
    objectGroups.createLockedGroup(KEY, NAME);
    when(groups.find(groupSourceId, KEY)).thenReturn(Optional.of(ALPHA));
    objectGroups.createLockedGroup(KEY, NAME);
    when(groups.rename(groupSourceId, KEY, RENAMED, ACTOR_ID)).thenReturn(ALPHA_RENAMED);
    objectGroups.renameGroup(KEY, RENAMED);
    when(groups.find(groupSourceId, KEY)).thenReturn(Optional.of(ALPHA_RETIRED));
    when(groups.reactivate(groupSourceId, KEY, ACTOR_ID)).thenReturn(ALPHA_RETIRED);
    objectGroups.createLockedGroup(KEY, RENAMED);
    when(groups.find(groupSourceId, KEY)).thenReturn(Optional.of(ALPHA_RENAMED));
    objectGroups.deleteGroup(KEY);

    var entries = sourceHistory();

    assertThat(entries)
        .extracting(AuditEntry::operation)
        .containsExactly(
            Operation.OBJECT_GROUPS_CHANGED,
            Operation.OBJECT_GROUPS_CHANGED,
            Operation.OBJECT_GROUPS_CHANGED,
            Operation.OBJECT_GROUPS_CHANGED,
            Operation.CREATE);
    assertThat(groupChanges()).containsExactly("CREATED", "RENAMED", "REACTIVATED", "DELETED");
    assertThat(entries)
        .allSatisfy(
            entry -> {
              assertThat(entry.actor().userId()).isEqualTo(ACTOR_ID);
              assertThat(entry.entityName()).startsWith("atomic-ds-groups-");
            });
    assertThat(entries.getFirst().change()).contains(KEY, ALPHA.id().toString(), RENAMED);
  }

  @Test
  void objectGroups_aDeleteWhoseDeletionCannotBeQueuedLeavesNoEntry() {
    when(groups.find(groupSourceId, KEY)).thenReturn(Optional.of(ALPHA));
    doThrow(new IllegalStateException("An Object Group record could not be queued"))
        .when(groupRecords)
        .publishDeleted(groupSourceId, KEY, true);

    assertThatThrownBy(() -> objectGroups.deleteGroup(KEY))
        .isInstanceOf(IllegalStateException.class);

    assertThat(groupChanges()).isEmpty();
  }

  @Test
  void objectGroups_aCreateWhoseReactivationCannotBeQueuedLeavesNoEntry() {
    when(groups.find(groupSourceId, KEY)).thenReturn(Optional.empty());
    when(groups.count(groupSourceId)).thenReturn(0L);
    when(groups.create(groupSourceId, KEY, NAME, true, ACTOR_ID)).thenReturn(ALPHA);
    doThrow(new IllegalStateException("An Object Group record could not be queued"))
        .when(groupRecords)
        .publishReactivated(groupSourceId, KEY, ObjectGroupCreation.CREATE);

    assertThatThrownBy(() -> objectGroups.createLockedGroup(KEY, NAME))
        .isInstanceOf(IllegalStateException.class);

    assertThat(groupChanges()).isEmpty();
  }

  @Test
  void objectGroups_aReactivationThatCannotBeQueuedLeavesNoEntry() {
    when(groups.find(groupSourceId, KEY)).thenReturn(Optional.of(ALPHA_RETIRED));
    when(groups.reactivate(groupSourceId, KEY, ACTOR_ID)).thenReturn(ALPHA_RETIRED);
    doThrow(new IllegalStateException("An Object Group record could not be queued"))
        .when(groupRecords)
        .publishReactivated(groupSourceId, KEY, ObjectGroupCreation.REACTIVATE);

    assertThatThrownBy(() -> objectGroups.createLockedGroup(KEY, RENAMED))
        .isInstanceOf(IllegalStateException.class);

    assertThat(groupChanges()).isEmpty();
  }

  /** The entry joins the change's transaction: a failure after it is written takes it back. */
  @Test
  void objectGroups_whenRecordingFailsAfterInsert_leavesNoRow() {
    recorder.failNext(Operation.OBJECT_GROUPS_CHANGED);
    when(groups.find(groupSourceId, KEY)).thenReturn(Optional.empty());
    when(groups.count(groupSourceId)).thenReturn(0L);
    when(groups.create(groupSourceId, KEY, NAME, true, ACTOR_ID)).thenReturn(ALPHA);

    assertThatThrownBy(() -> objectGroups.createLockedGroup(KEY, NAME))
        .isInstanceOf(IllegalStateException.class);

    assertThat(recorder.transactionActiveAtInvocation()).isTrue();
    assertThat(recorder.rowsVisibleBeforeFailure()).isEqualTo(1);
    assertThat(groupChanges()).isEmpty();
  }

  private List<AuditEntry> sourceHistory() {
    return history
        .findPage(
            new AuditQuery(
                EntityType.DATA_SOURCE,
                groupSourceId,
                null,
                null,
                null,
                null,
                0,
                AuditQuery.DEFAULT_SIZE))
        .content();
  }

  /** What each Object Group entry of the source says happened, oldest first. */
  private List<String> groupChanges() {
    return jdbcTemplate.queryForList(
        "SELECT change->>'objectGroup' FROM audit.audit_history"
            + " WHERE entity_id = ? AND operation = 'OBJECT_GROUPS_CHANGED' ORDER BY id",
        String.class,
        groupSourceId);
  }

  /** Another change of the source, recorded before its groups changed. */
  private void recordSourceCreated() {
    new TransactionTemplate(transactionManager)
        .executeWithoutResult(
            _ ->
                recorder.record(
                    new AuditEvent(
                        EntityType.DATA_SOURCE,
                        groupSourceId,
                        "atomic-ds-groups-" + groupSourceId,
                        Operation.CREATE,
                        actor,
                        projection.create("atomic-ds-groups-" + groupSourceId, null),
                        AuditEvent.CURRENT_CHANGE_VERSION)));
  }

  private UUID seedIntegratedSource() {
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
        "atomic-ds-groups-" + id,
        """
        {"transport":{"type":"tcp","host":"groups.example.test","port":9090,
                      "security":{"type":"none"}}}
        """,
        NativeConnectionSchema.V1_REFERENCE.integrationId(),
        NativeConnectionSchema.V1_REFERENCE.schemaVersion(),
        AccessMode.READ.getAccess(),
        MAPPER_ID);
    return id;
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
        "atomic-ds-" + id,
        """
        {"transport":{"type":"tcp","host":"h","port":1,
                      "security":{"type":"none"}}}
        """,
        NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId(),
        NativeIntegrationFixture.CONNECTION_SCHEMA.schemaVersion(),
        MAPPER_ID);
    return id;
  }

  private Object archivedAt() {
    return jdbcTemplate.queryForObject(
        "SELECT archived_at FROM profiles.data_source WHERE id = ?", Object.class, sourceId);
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
    jdbcTemplate.update("DELETE FROM profiles.data_source WHERE name LIKE 'atomic-ds-%'");
    jdbcTemplate.update("DELETE FROM opencop_user WHERE id = ?", ACTOR_ID);
  }
}
