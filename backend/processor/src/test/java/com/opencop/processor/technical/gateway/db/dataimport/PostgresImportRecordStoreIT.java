// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.gateway.db.dataimport;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.component.database.AbstractDatabaseIT;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
import com.opencop.processor.business.model.dataimport.ImportKey;
import com.opencop.processor.business.model.dataimport.ImportRecordWrites;
import com.opencop.processor.component.support.ProcessorComponentTestDatabaseConfig;
import com.opencop.processor.technical.spring.config.ConnectionWriteGuardConfig;
import java.util.ArrayList;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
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

/** Which objects each import of a source produced, written as a batch asks, against the schema. */
@SpringBootTest(
    webEnvironment = WebEnvironment.NONE,
    classes = PostgresImportRecordStoreIT.TestApplication.class)
class PostgresImportRecordStoreIT extends AbstractDatabaseIT {

  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000d01");
  private static final UUID IMPORT = UUID.fromString("00000000-0000-4000-8000-000000000d11");
  private static final UUID OTHER_IMPORT = UUID.fromString("00000000-0000-4000-8000-000000000d12");
  private static final UUID MAPPER_ID = UUID.fromString("00000000-0000-4000-8000-000000000d21");
  private static final UUID INTEGRATION_ID =
      NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId();
  private static final ImportRecordWrites NOTHING = new ImportRecordWrites(Set.of(), Map.of());

  @Autowired private PostgresImportRecordStore store;
  @Autowired private JdbcTemplate jdbcTemplate;

  @BeforeEach
  void aLiveSourceWithNoImports() {
    jdbcTemplate.execute("DELETE FROM geo.import_object");
    seedSource();
    jdbcTemplate.update(
        "UPDATE profiles.data_source SET archived_at = NULL, archived_by = NULL WHERE id = ?",
        SOURCE);
  }

  @Test
  void recordsWhatABatchProducedForEachOfItsImports() {
    recordWrites(
        new ImportRecordWrites(
            Set.of(),
            Map.of(key(IMPORT), Set.of("alpha", "bravo"), key(OTHER_IMPORT), Set.of("charlie"))));

    assertThat(store.objectIds(SOURCE, IMPORT)).containsExactlyInAnyOrder("alpha", "bravo");
    assertThat(store.objectIds(SOURCE, OTHER_IMPORT)).containsExactly("charlie");
  }

  @Test
  void anObjectRecordedAgainStaysRecordedOnce() {
    recordWrites(recording(IMPORT, "alpha"));
    recordWrites(recording(IMPORT, "alpha"));

    assertThat(
            jdbcTemplate.queryForObject(
                "SELECT count(*) FROM geo.import_object WHERE source_id = ?",
                Integer.class,
                SOURCE))
        .isEqualTo(1);
  }

  /** An import forgotten and producing again in one batch keeps what it produced after. */
  @Test
  void anImportABatchForgetsLosesWhatWasStoredBeforeWhatTheBatchRecords() {
    recordWrites(
        new ImportRecordWrites(
            Set.of(), Map.of(key(IMPORT), Set.of("alpha"), key(OTHER_IMPORT), Set.of("charlie"))));

    recordWrites(new ImportRecordWrites(Set.of(key(IMPORT)), Map.of(key(IMPORT), Set.of("bravo"))));

    assertThat(store.objectIds(SOURCE, IMPORT)).containsExactly("bravo");
    assertThat(store.objectIds(SOURCE, OTHER_IMPORT)).containsExactly("charlie");
  }

  @Test
  void forgettingSomeOfAnImportsObjectsKeepsTheRest() {
    recordWrites(
        new ImportRecordWrites(
            Set.of(),
            Map.of(key(IMPORT), Set.of("alpha", "bravo"), key(OTHER_IMPORT), Set.of("alpha"))));

    store.forget(SOURCE, IMPORT, Set.of("alpha"));

    assertThat(store.objectIds(SOURCE, IMPORT)).containsExactly("bravo");
    assertThat(store.objectIds(SOURCE, OTHER_IMPORT)).containsExactly("alpha");
  }

  @Test
  void theWritesAreAskedForWithEachSourceAsTheGuardHoldsIt() {
    var unknown = UUID.randomUUID();
    var given = new ArrayList<Map<UUID, Optional<HeldConnection>>>();

    store.recordWrites(
        Set.of(SOURCE, unknown),
        held -> {
          given.add(Map.copyOf(held));
          return NOTHING;
        });

    assertThat(given)
        .containsExactly(
            Map.of(
                SOURCE,
                Optional.of(new HeldConnection(false, INTEGRATION_ID)),
                unknown,
                Optional.empty()));
  }

  @Test
  void anArchivedSourceIsHeldAsArchived() {
    archive(SOURCE);
    var given = new ArrayList<Optional<HeldConnection>>();

    store.recordWrites(
        Set.of(SOURCE),
        held -> {
          given.add(held.get(SOURCE));
          return NOTHING;
        });

    assertThat(given).containsExactly(Optional.of(new HeldConnection(true, INTEGRATION_ID)));
  }

  private void recordWrites(ImportRecordWrites writes) {
    store.recordWrites(Set.of(SOURCE), _ -> writes);
  }

  private static ImportRecordWrites recording(UUID importId, String objectId) {
    return new ImportRecordWrites(Set.of(), Map.of(key(importId), Set.of(objectId)));
  }

  private static ImportKey key(UUID importId) {
    return new ImportKey(SOURCE, importId);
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
        VALUES (?, 1, 'Import records fixture', 'Fixture', false, CAST('null' AS jsonb), false)
        ON CONFLICT DO NOTHING
        """,
        MAPPER_ID);
    jdbcTemplate.update(
        """
        INSERT INTO profiles.data_source
          (id, name, ingress_mapper_id, connection_spec, integration_id,
           connection_schema_version)
        VALUES (?, 'Import records fixture source', ?, CAST('{}' AS jsonb), ?, ?)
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

  @SpringBootConfiguration
  @EnableAutoConfiguration(
      exclude = {
        DataRedisAutoConfiguration.class,
        DataRedisReactiveAutoConfiguration.class,
        DataRedisRepositoriesAutoConfiguration.class
      })
  @Import({
    PostgresImportRecordStore.class,
    ConnectionWriteGuardConfig.class,
    ProcessorComponentTestDatabaseConfig.class
  })
  static class TestApplication {}
}
