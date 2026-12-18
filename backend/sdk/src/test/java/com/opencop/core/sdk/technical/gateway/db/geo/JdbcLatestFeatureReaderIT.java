// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.geo;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.technical.gateway.db.FlywayGeoFeaturesPlaceholders;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.IOException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.geojson.Feature;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

/** The latest revision of an object, which a delete or a hide of it starts from. */
@Timeout(30)
class JdbcLatestFeatureReaderIT {

  private static final UUID SOURCE_ID = UUID.fromString("550e8400-e29b-41d4-a716-446655446201");
  private static final UUID OTHER_SOURCE_ID =
      UUID.fromString("550e8400-e29b-41d4-a716-446655446202");
  private static final String OBJECT_ID = "object-alpha";
  private static final String OTHER_OBJECT_ID = "object-bravo";
  private static final OffsetDateTime PERSISTED_AT = OffsetDateTime.parse("2026-10-16T10:00:00Z");
  private static final OffsetDateTime EARLIER = OffsetDateTime.parse("2026-10-16T09:00:00Z");
  private static final OffsetDateTime LATER = OffsetDateTime.parse("2026-10-16T09:00:05Z");

  private static EmbeddedPostgres postgres;
  private static DataSource dataSource;

  private final JdbcTemplate jdbc = new JdbcTemplate(dataSource);
  private final JdbcLatestFeatureReader reader =
      new JdbcLatestFeatureReader(new NamedParameterJdbcTemplate(jdbc));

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
  void noFeatures() {
    jdbc.execute("DELETE FROM geo.features");
  }

  /** Updates persisted in one batch share their creation time; the latest event comes first. */
  @Test
  void theLatestOfUpdatesPersistedTogetherIsTheNewestEvent() {
    insertFeature(SOURCE_ID, PERSISTED_AT, EARLIER, "earlier");
    insertFeature(SOURCE_ID, PERSISTED_AT, LATER, "latest");

    assertThat(nameOf(reader.findLatest(SOURCE_ID, OBJECT_ID))).contains("latest");
  }

  @Test
  void anOlderEventPersistedAfterANewerOneIsNotTheLatest() {
    insertFeature(SOURCE_ID, PERSISTED_AT, LATER, "latest");
    insertFeature(SOURCE_ID, PERSISTED_AT.plusSeconds(1), EARLIER, "persisted late");

    assertThat(nameOf(reader.findLatest(SOURCE_ID, OBJECT_ID))).contains("latest");
  }

  @Test
  void anObjectNeverStoredHasNoLatestRevision() {
    assertThat(reader.findLatest(SOURCE_ID, OBJECT_ID)).isEmpty();
  }

  @Test
  void anotherSourcesObjectWithTheSameIdIsNotTheLatestRevision() {
    insertFeature(OTHER_SOURCE_ID, PERSISTED_AT, LATER, "elsewhere");

    assertThat(reader.findLatest(SOURCE_ID, OBJECT_ID)).isEmpty();
  }

  @Test
  void readsTheLatestRevisionOfManyObjectsAndLeavesOutThoseNeverStored() {
    insertFeature(SOURCE_ID, OBJECT_ID, PERSISTED_AT, EARLIER, "earlier");
    insertFeature(SOURCE_ID, OBJECT_ID, PERSISTED_AT, LATER, "latest");
    insertFeature(SOURCE_ID, OTHER_OBJECT_ID, PERSISTED_AT, EARLIER, "bravo");
    insertFeature(OTHER_SOURCE_ID, "object-charlie", PERSISTED_AT, LATER, "elsewhere");

    var latest =
        reader.findLatest(SOURCE_ID, List.of(OBJECT_ID, OTHER_OBJECT_ID, "object-charlie"));

    assertThat(latest).containsOnlyKeys(OBJECT_ID, OTHER_OBJECT_ID);
    assertThat(latest.get(OBJECT_ID).<String>getProperty("name")).isEqualTo("latest");
    assertThat(latest.get(OTHER_OBJECT_ID).<String>getProperty("name")).isEqualTo("bravo");
  }

  /**
   * Each object's latest, out of a history with ties down to the event id, is the one the single
   * read gives.
   */
  @Test
  void readsForEachObjectWhatTheSingleReadGives() {
    for (var objectId : List.of(OBJECT_ID, OTHER_OBJECT_ID)) {
      insertFeature(SOURCE_ID, objectId, PERSISTED_AT, EARLIER, objectId + " earlier");
      insertFeature(SOURCE_ID, objectId, PERSISTED_AT, LATER, objectId + " latest");
      insertFeature(SOURCE_ID, objectId, PERSISTED_AT.plusSeconds(1), EARLIER, objectId + " late");
      insertFeature(SOURCE_ID, objectId, PERSISTED_AT.plusSeconds(1), LATER, objectId + " tied");
      insertFeature(
          SOURCE_ID, objectId, PERSISTED_AT.plusSeconds(1), LATER, objectId + " tied too");
    }

    var latest = reader.findLatest(SOURCE_ID, List.of(OBJECT_ID, OTHER_OBJECT_ID));

    for (var objectId : List.of(OBJECT_ID, OTHER_OBJECT_ID)) {
      var single = nameOf(reader.findLatest(SOURCE_ID, objectId));
      assertThat(single)
          .hasValueSatisfying(
              name -> assertThat(name).isIn(objectId + " tied", objectId + " tied too"));
      assertThat(nameOf(Optional.ofNullable(latest.get(objectId)))).isEqualTo(single);
    }
  }

  /** A large import is read a batch at a time, every object found whichever batch it falls in. */
  @Test
  void readsMoreObjectsThanOneBatchHolds() {
    var objectIds = new ArrayList<String>();
    for (var i = 0; i <= JdbcLatestFeatureReader.MANY_BATCH; i++) {
      var objectId = "object-" + i;
      objectIds.add(objectId);
      insertFeature(SOURCE_ID, objectId, PERSISTED_AT, LATER, objectId);
    }

    assertThat(reader.findLatest(SOURCE_ID, objectIds)).hasSize(objectIds.size());
  }

  private static Optional<Object> nameOf(Optional<Feature> feature) {
    return feature.map(found -> found.getProperty("name"));
  }

  private void insertFeature(
      UUID sourceId, OffsetDateTime createdAt, OffsetDateTime startAt, String name) {
    insertFeature(sourceId, OBJECT_ID, createdAt, startAt, name);
  }

  private void insertFeature(
      UUID sourceId,
      String objectId,
      OffsetDateTime createdAt,
      OffsetDateTime startAt,
      String name) {
    jdbc.update(
        """
        INSERT INTO geo.features (
          id, feature_kind, source, object_id, created_at, start_at, geom, payload
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb))
        """,
        UUID.randomUUID(),
        "event",
        sourceId,
        objectId,
        createdAt,
        startAt,
        "POINT(1 2)",
        "{\"type\":\"Feature\",\"geometry\":{\"type\":\"Point\",\"coordinates\":[1,2]},"
            + "\"properties\":{\"name\":\""
            + name
            + "\"}}");
  }
}
