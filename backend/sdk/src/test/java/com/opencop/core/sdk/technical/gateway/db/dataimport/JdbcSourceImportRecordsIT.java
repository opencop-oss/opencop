// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.dataimport;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.technical.gateway.db.FlywayGeoFeaturesPlaceholders;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.IOException;
import java.util.List;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.jdbc.core.JdbcTemplate;

/** Forgetting a source's import records, against the host's schema. */
@Timeout(30)
class JdbcSourceImportRecordsIT {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000c01");
  private static final UUID OTHER_SOURCE_ID =
      UUID.fromString("00000000-0000-4000-8000-000000000c02");
  private static final UUID IMPORT_ID = UUID.fromString("00000000-0000-4000-8000-000000000c11");
  private static final UUID OTHER_IMPORT_ID =
      UUID.fromString("00000000-0000-4000-8000-000000000c12");
  private static final UUID MAPPER_ID = UUID.fromString("00000000-0000-4000-8000-000000000c21");
  private static final UUID INTEGRATION_ID =
      NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId();

  private static EmbeddedPostgres postgres;
  private static DataSource dataSource;

  private final JdbcTemplate jdbc = new JdbcTemplate(dataSource);
  private final JdbcSourceImportRecords store = new JdbcSourceImportRecords(jdbc);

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
  void twoSourcesWithNoImports() {
    jdbc.execute("DELETE FROM geo.import_object");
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
        VALUES (?, 1, 'Import records fixture', 'Fixture', false, CAST('null' AS jsonb), false)
        ON CONFLICT DO NOTHING
        """,
        MAPPER_ID);
    insertSource(SOURCE_ID);
    insertSource(OTHER_SOURCE_ID);
  }

  @Test
  void forgettingASourceForgetsEveryImportOfItsOnly() {
    insertRow(SOURCE_ID, IMPORT_ID, "alpha");
    insertRow(SOURCE_ID, OTHER_IMPORT_ID, "bravo");
    insertRow(OTHER_SOURCE_ID, IMPORT_ID, "charlie");

    store.forgetSource(SOURCE_ID);

    assertThat(objectIds(SOURCE_ID)).isEmpty();
    assertThat(objectIds(OTHER_SOURCE_ID)).containsExactly("charlie");
  }

  @Test
  void deletingTheSourceDeletesItsImportRecords() {
    insertRow(SOURCE_ID, IMPORT_ID, "alpha");

    jdbc.update("DELETE FROM profiles.data_source WHERE id = ?", SOURCE_ID);

    assertThat(objectIds(SOURCE_ID)).isEmpty();
  }

  private void insertRow(UUID sourceId, UUID importId, String objectId) {
    jdbc.update(
        "INSERT INTO geo.import_object (source_id, import_id, object_id) VALUES (?, ?, ?)",
        sourceId,
        importId,
        objectId);
  }

  private List<String> objectIds(UUID sourceId) {
    return jdbc.queryForList(
        "SELECT object_id FROM geo.import_object WHERE source_id = ?", String.class, sourceId);
  }

  private void insertSource(UUID sourceId) {
    jdbc.update(
        """
        INSERT INTO profiles.data_source
          (id, name, ingress_mapper_id, connection_spec, integration_id,
           connection_schema_version)
        VALUES (?, ?, ?, CAST('{}' AS jsonb), ?, ?)
        ON CONFLICT DO NOTHING
        """,
        sourceId,
        "Import records fixture " + sourceId,
        MAPPER_ID,
        INTEGRATION_ID,
        NativeIntegrationFixture.CONNECTION_SCHEMA.schemaVersion());
  }
}
