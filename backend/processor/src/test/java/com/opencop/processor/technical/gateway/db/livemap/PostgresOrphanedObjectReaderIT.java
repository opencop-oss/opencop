// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.gateway.db.livemap;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.component.database.AbstractDatabaseIT;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
import com.opencop.processor.component.support.ProcessorComponentTestDatabaseConfig;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Map;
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

@SpringBootTest(
    webEnvironment = WebEnvironment.NONE,
    classes = PostgresOrphanedObjectReaderIT.TestApplication.class)
class PostgresOrphanedObjectReaderIT extends AbstractDatabaseIT {

  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000f01");
  private static final UUID OTHER_SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000f02");
  private static final UUID MAPPER_ID = UUID.fromString("00000000-0000-4000-8000-000000000f21");
  private static final UUID IMPORT = UUID.fromString("00000000-0000-4000-8000-000000000f31");
  private static final UUID INTEGRATION_ID =
      NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId();
  private static final String OBJECT_ID = "OBJECT-1";
  private static final String OTHER_OBJECT_ID = "OBJECT-2";
  private static final String GROUP = "group-alpha";
  private static final Instant EARLIER = Instant.parse("2026-12-03T10:00:00Z");
  private static final Instant LATER = Instant.parse("2026-12-03T10:05:00Z");

  @Autowired private PostgresOrphanedObjectReader reader;
  @Autowired private JdbcTemplate jdbcTemplate;

  @BeforeEach
  void twoSourcesWithNothingRecorded() {
    jdbcTemplate.execute("TRUNCATE TABLE geo.object_group_membership");
    jdbcTemplate.update(
        "DELETE FROM geo.import_object WHERE source_id IN (?, ?)", SOURCE, OTHER_SOURCE);
    jdbcTemplate.update("DELETE FROM geo.features WHERE source IN (?, ?)", SOURCE, OTHER_SOURCE);
    seedSources();
  }

  /** An orphan comes with its latest revision by event time, not the last one stored. */
  @Test
  void anObjectInNoGroupAndProducedByNoImportIsOrphanedWithItsLatestRevision() {
    storeRevision(SOURCE, OBJECT_ID, "latest", LATER, EARLIER);
    storeRevision(SOURCE, OBJECT_ID, "earlier", EARLIER, LATER);

    var orphaned = reader.orphaned(Map.of(SOURCE, Set.of(OBJECT_ID)));

    assertThat(orphaned).containsOnlyKeys(SOURCE);
    assertThat(orphaned.get(SOURCE).objectIds()).containsExactly(OBJECT_ID);
    assertThat(orphaned.get(SOURCE).stored().get(OBJECT_ID).<String>getProperty("label"))
        .isEqualTo("latest");
  }

  /** Only a membership of the object's own source keeps it. */
  @Test
  void anObjectInAGroupOfItsSourceIsNotOrphaned() {
    join(SOURCE, OBJECT_ID);
    join(OTHER_SOURCE, OTHER_OBJECT_ID);

    var orphaned =
        reader.orphaned(
            Map.of(SOURCE, Set.of(OBJECT_ID, OTHER_OBJECT_ID), OTHER_SOURCE, Set.of(OBJECT_ID)));

    assertThat(orphaned).containsOnlyKeys(SOURCE, OTHER_SOURCE);
    assertThat(orphaned.get(SOURCE).objectIds()).containsExactly(OTHER_OBJECT_ID);
    assertThat(orphaned.get(OTHER_SOURCE).objectIds()).containsExactly(OBJECT_ID);
  }

  /** What an import produced only leaves the map with its import. */
  @Test
  void anObjectAnImportOfItsSourceProducedIsNotOrphaned() {
    jdbcTemplate.update(
        "INSERT INTO geo.import_object (source_id, import_id, object_id) VALUES (?, ?, ?)",
        SOURCE,
        IMPORT,
        OBJECT_ID);

    var orphaned = reader.orphaned(Map.of(SOURCE, Set.of(OBJECT_ID, OTHER_OBJECT_ID)));

    assertThat(orphaned.get(SOURCE).objectIds()).containsExactly(OTHER_OBJECT_ID);
  }

  /** An object its source never sent is orphaned, with nothing stored to take off the map. */
  @Test
  void anOrphanWithNoStoredRevisionComesWithoutOne() {
    var orphaned = reader.orphaned(Map.of(SOURCE, Set.of(OBJECT_ID)));

    assertThat(orphaned.get(SOURCE).objectIds()).containsExactly(OBJECT_ID);
    assertThat(orphaned.get(SOURCE).stored()).isEmpty();
  }

  @Test
  void askingNothingFindsNothing() {
    assertThat(reader.orphaned(Map.of())).isEmpty();
    assertThat(reader.orphaned(Map.of(SOURCE, Set.of()))).isEmpty();
  }

  private void join(UUID source, String objectId) {
    jdbcTemplate.update(
        "INSERT INTO geo.object_group_membership (source, group_key, object_id) VALUES (?, ?, ?)",
        source,
        GROUP,
        objectId);
  }

  private void storeRevision(
      UUID source, String objectId, String label, Instant startAt, Instant createdAt) {
    var eventId = UUID.randomUUID();
    jdbcTemplate.update(
        """
        INSERT INTO geo.features(
          id, feature_kind, source, object_id, created_at, start_at, stale_at, geom, payload
        )
        VALUES (?, 'event', ?, ?, ?, ?, NULL, ?, ?::jsonb)
        """,
        eventId,
        source,
        objectId,
        Timestamp.from(createdAt),
        Timestamp.from(startAt),
        "{\"type\":\"Point\",\"coordinates\":[-73.5,45.5]}",
        """
        {"type":"Feature","geometry":{"type":"Point","coordinates":[-73.5,45.5]},\
        "properties":{"label":"%s","opencop":{"id":"%s","objectId":"%s","source":"%s"}}}
        """
            .formatted(label, eventId, objectId, source));
  }

  /** Two live sources bound to Native, so imports can be recorded for them. */
  private void seedSources() {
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
        VALUES (?, 1, 'Orphan reader fixture', 'Fixture', false, CAST('null' AS jsonb), false)
        ON CONFLICT DO NOTHING
        """,
        MAPPER_ID);
    for (var source : new UUID[] {SOURCE, OTHER_SOURCE}) {
      jdbcTemplate.update(
          """
          INSERT INTO profiles.data_source
            (id, name, ingress_mapper_id, connection_spec, integration_id,
             connection_schema_version)
          VALUES (?, ?, ?, CAST('{}' AS jsonb), ?, ?)
          ON CONFLICT (id) DO NOTHING
          """,
          source,
          "Orphan reader fixture " + source,
          MAPPER_ID,
          INTEGRATION_ID,
          NativeIntegrationFixture.CONNECTION_SCHEMA.schemaVersion());
    }
  }

  @SpringBootConfiguration
  @EnableAutoConfiguration(
      exclude = {
        DataRedisAutoConfiguration.class,
        DataRedisReactiveAutoConfiguration.class,
        DataRedisRepositoriesAutoConfiguration.class
      })
  @Import({PostgresOrphanedObjectReader.class, ProcessorComponentTestDatabaseConfig.class})
  static class TestApplication {}
}
