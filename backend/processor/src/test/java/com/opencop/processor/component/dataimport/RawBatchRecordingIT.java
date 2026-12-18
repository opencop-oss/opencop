// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.component.dataimport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;

import com.opencop.core.sdk.component.database.AbstractDatabaseIT;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.core.sdk.ports.gateway.cache.CachePublisher;
import com.opencop.core.sdk.ports.gateway.geo.LatestFeatureReader;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
import com.opencop.processor.business.model.dataimport.ImportGroupChange;
import com.opencop.processor.business.model.objectgroup.ObjectGroupMessage;
import com.opencop.processor.business.usecase.dataimport.ImportRecorder;
import com.opencop.processor.business.usecase.event.RawBatchRecorder;
import com.opencop.processor.business.usecase.event.ReportedFileAttachments;
import com.opencop.processor.business.usecase.objectgroup.GroupChangeRecorder;
import com.opencop.processor.component.support.ProcessorComponentTestDatabaseConfig;
import com.opencop.processor.technical.gateway.db.dataimport.PostgresImportRecordStore;
import com.opencop.processor.technical.gateway.db.objectgroup.PostgresObjectGroupMembershipStore;
import com.opencop.processor.technical.spring.config.ConnectionWriteGuardConfig;
import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.geojson.Feature;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisReactiveAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisRepositoriesAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Records a raw batch's imports and memberships together, over the real stores: a batch that fails
 * to record its memberships leaves the import record as it was, so trying it again resolves its
 * changes by import against the same objects. Its Object Group changes are announced only once it
 * committed.
 */
@SpringBootTest(
    webEnvironment = WebEnvironment.NONE,
    classes = RawBatchRecordingIT.TestApplication.class)
class RawBatchRecordingIT extends AbstractDatabaseIT {

  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000e01");
  private static final UUID IMPORT = UUID.fromString("00000000-0000-4000-8000-000000000e11");
  private static final UUID MAPPER_ID = UUID.fromString("00000000-0000-4000-8000-000000000e21");
  private static final UUID INTEGRATION_ID =
      NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId();
  private static final String GROUP = "group-alpha";

  @Autowired private PostgresImportRecordStore importStore;
  @Autowired private PostgresObjectGroupMembershipStore membershipStore;
  @Autowired private PlatformTransactionManager transactionManager;
  @Autowired private JdbcTemplate jdbcTemplate;

  /** Whether a transaction was open as each announcement was published, in order. */
  private final List<Boolean> publishedInTransaction = new ArrayList<>();

  private final CachePublisher<ObjectGroupAnnouncement> announcements =
      _ ->
          publishedInTransaction.add(TransactionSynchronizationManager.isActualTransactionActive());

  private ImportRecorder imports;

  @BeforeEach
  void aLiveSourceWithNoImportsOrMemberships() {
    jdbcTemplate.execute("DELETE FROM geo.import_object");
    jdbcTemplate.execute("TRUNCATE TABLE geo.object_group_membership");
    jdbcTemplate.execute("TRUNCATE TABLE geo.object_group_observation");
    seedSource();
    jdbcTemplate.update(
        "UPDATE profiles.data_source SET archived_at = NULL, archived_by = NULL WHERE id = ?",
        SOURCE);
    imports = new ImportRecorder(importStore, mock(LatestFeatureReader.class), Clock.systemUTC());
  }

  @Test
  void aBatchWhoseMembershipsFailToRecordLeavesTheImportRecordAsItWas() {
    var batch = imports.newBatch();
    batch.produced(SOURCE, IMPORT, mapped("alpha"));

    assertThatThrownBy(() -> failingMemberships().recordBatch(batch, List.of(), List.of()))
        .isInstanceOf(IllegalStateException.class);

    assertThat(importStore.objectIds(SOURCE, IMPORT)).isEmpty();
  }

  /** The first try's forget is rolled back with its memberships, so the retry finds the objects. */
  @Test
  void aJoinFollowedByAForgetOfItsImportJoinsTheSameObjectsWhenTriedAgain() {
    var produced = imports.newBatch();
    produced.produced(SOURCE, IMPORT, mapped("alpha", "bravo"));
    recorder().recordBatch(produced, List.of(), List.of());

    assertThatThrownBy(() -> joinThenForget(failingMemberships()))
        .isInstanceOf(IllegalStateException.class);
    joinThenForget(recorder());

    assertThat(members()).containsExactlyInAnyOrder("alpha", "bravo");
    assertThat(importStore.objectIds(SOURCE, IMPORT)).isEmpty();
  }

  /** Browsers hear of a batch's revisions only once the batch committed. */
  @Test
  void aBatchsObjectGroupChangesAreAnnouncedOnceItCommitted() {
    var produced = imports.newBatch();
    produced.produced(SOURCE, IMPORT, mapped("alpha", "bravo"));
    recorder().recordBatch(produced, List.of(), List.of());

    joinThenForget(recorder());

    assertThat(publishedInTransaction).containsExactly(false);
  }

  /**
   * A batch that fails after recording its memberships is rolled back, and its retry counts the
   * same revisions again: none of them is announced before.
   */
  @Test
  void aBatchThatFailsAfterRecordingItsMembershipsAnnouncesNothing() {
    var produced = imports.newBatch();
    produced.produced(SOURCE, IMPORT, mapped("alpha", "bravo"));
    recorder().recordBatch(produced, List.of(), List.of());

    assertThatThrownBy(() -> joinThenForget(failingFileLinks()))
        .isInstanceOf(IllegalStateException.class);

    assertThat(publishedInTransaction).isEmpty();
    assertThat(members()).isEmpty();
  }

  @Test
  void anArchivedSourceRecordsNoImport() {
    archive(SOURCE);
    var batch = imports.newBatch();
    batch.produced(SOURCE, IMPORT, mapped("alpha"));

    recorder().recordBatch(batch, List.of(), List.of());

    assertThat(importStore.objectIds(SOURCE, IMPORT)).isEmpty();
  }

  private void joinThenForget(RawBatchRecorder recorder) {
    var batch = imports.newBatch();
    ObjectGroupMessage joined =
        batch.grouped(
            new ImportGroupChange(
                SOURCE, INTEGRATION_ID, IMPORT, GROUP, ImportGroupChange.Kind.JOIN));
    batch.forget(SOURCE, IMPORT);
    recorder.recordBatch(batch, List.of(joined), List.of());
  }

  private RawBatchRecorder recorder() {
    return new RawBatchRecorder(
        new TransactionTemplate(transactionManager),
        new GroupChangeRecorder(membershipStore, announcements),
        mock(ReportedFileAttachments.class));
  }

  private RawBatchRecorder failingFileLinks() {
    var failing = mock(ReportedFileAttachments.class);
    doThrow(new IllegalStateException("Files failed to link")).when(failing).linkBatch(any());
    return new RawBatchRecorder(
        new TransactionTemplate(transactionManager),
        new GroupChangeRecorder(membershipStore, announcements),
        failing);
  }

  private RawBatchRecorder failingMemberships() {
    var failing = mock(GroupChangeRecorder.class);
    doThrow(new IllegalStateException("Memberships failed to record"))
        .when(failing)
        .recordBatch(any());
    return new RawBatchRecorder(
        new TransactionTemplate(transactionManager), failing, mock(ReportedFileAttachments.class));
  }

  private List<String> members() {
    return jdbcTemplate.queryForList(
        "SELECT object_id FROM geo.object_group_membership WHERE source = ? AND group_key = ?",
        String.class,
        SOURCE,
        GROUP);
  }

  /** A live source bound to Native. */
  private void seedSource() {
    NativeIntegrationFixture.seed(jdbcTemplate);
    jdbcTemplate.update(
        """
        INSERT INTO profiles.mapper (id, qualifier, integration_id)
        VALUES (?, 'INGRESS'::profiles.mapper_qualifier, ?) ON CONFLICT DO NOTHING
        """,
        MAPPER_ID,
        INTEGRATION_ID);
    jdbcTemplate.update(
        """
        INSERT INTO profiles.data_mapper
          (id, version, name, description, editable, mapper, archived)
        VALUES (?, 1, 'Raw batch fixture', 'Fixture', false, CAST('null' AS jsonb), false)
        ON CONFLICT DO NOTHING
        """,
        MAPPER_ID);
    jdbcTemplate.update(
        """
        INSERT INTO profiles.data_source
          (id, name, ingress_mapper_id, connection_spec, integration_id,
           connection_schema_version)
        VALUES (?, 'Raw batch fixture source', ?, CAST('{}' AS jsonb), ?, ?)
        ON CONFLICT (id) DO NOTHING
        """,
        SOURCE,
        MAPPER_ID,
        INTEGRATION_ID,
        NativeIntegrationFixture.CONNECTION_SCHEMA.schemaVersion());
  }

  /** Archives a source as Core does, by an administrator. */
  private void archive(UUID source) {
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
        source);
  }

  /** The objects a record of the import mapped; their revisions do not matter to the store. */
  private static Map<String, Feature> mapped(String... objectIds) {
    var revisions = new LinkedHashMap<String, Feature>();
    for (var objectId : objectIds) {
      revisions.put(objectId, new Feature());
    }
    return revisions;
  }

  @SpringBootConfiguration
  @EnableAutoConfiguration(
      exclude = {
        DataRedisAutoConfiguration.class,
        DataRedisReactiveAutoConfiguration.class,
        DataRedisRepositoriesAutoConfiguration.class
      })
  @Import({
    PostgresImportRecordStore.class,
    PostgresObjectGroupMembershipStore.class,
    ConnectionWriteGuardConfig.class,
    ProcessorComponentTestDatabaseConfig.class
  })
  static class TestApplication {}
}
