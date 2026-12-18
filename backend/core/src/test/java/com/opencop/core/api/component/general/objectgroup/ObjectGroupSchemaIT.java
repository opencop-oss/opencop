// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.component.general.objectgroup;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.opencop.core.sdk.technical.gateway.db.FlywayGeoFeaturesPlaceholders;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.postgresql.util.PSQLException;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

/** The keys of Object Groups, once deleted groups are kept as records, and of their revision. */
class ObjectGroupSchemaIT {

  private static final Map<String, String> FLYWAY_PLACEHOLDERS =
      FlywayGeoFeaturesPlaceholders.defaultPlaceholders();
  private static final String KEY = "alpha";

  @Test
  void deletedGroupsAndOneLiveGroupShareAKeyButASecondLiveGroupIsRefused() throws Exception {
    try (var postgres = EmbeddedPostgres.builder().start()) {
      var dataSource = postgres.getPostgresDatabase();
      migrateAll(dataSource);
      var jdbc = new JdbcTemplate(dataSource);
      var source = UUID.randomUUID();

      insertGroup(jdbc, source, true);
      insertGroup(jdbc, source, true);
      insertGroup(jdbc, source, false);

      assertEquals(3, countGroups(jdbc, source));
      var error =
          assertThrows(
              DataIntegrityViolationException.class, () -> insertGroup(jdbc, source, false));
      var sqlCause = (PSQLException) NestedExceptionUtils.getMostSpecificCause(error);
      assertNotNull(sqlCause);
      assertEquals(
          "uk_object_group_source_key_live", sqlCause.getServerErrorMessage().getConstraint());
    }
  }

  @Test
  void aGroupIsKeyedByItsOwnId() throws Exception {
    try (var postgres = EmbeddedPostgres.builder().start()) {
      var dataSource = postgres.getPostgresDatabase();
      migrateAll(dataSource);
      var jdbc = new JdbcTemplate(dataSource);

      var primaryKeyColumns =
          jdbc.queryForList(
              """
              SELECT attribute.attname
              FROM pg_index index
              JOIN pg_attribute attribute
                ON attribute.attrelid = index.indrelid AND attribute.attnum = ANY(index.indkey)
              WHERE index.indrelid = 'geo.object_group'::regclass AND index.indisprimary
              """,
              String.class);

      assertEquals(List.of("id"), primaryKeyColumns);
    }
  }

  @Test
  void aSourcesObjectGroupRevisionIsOneRowKeyedByTheSource() throws Exception {
    try (var postgres = EmbeddedPostgres.builder().start()) {
      var dataSource = postgres.getPostgresDatabase();
      migrateAll(dataSource);
      var jdbc = new JdbcTemplate(dataSource);
      var source = UUID.randomUUID();
      jdbc.update("INSERT INTO geo.object_group_revision (source, revision) VALUES (?, 1)", source);

      var error =
          assertThrows(
              DataIntegrityViolationException.class,
              () ->
                  jdbc.update(
                      "INSERT INTO geo.object_group_revision (source, revision) VALUES (?, 2)",
                      source));
      var sqlCause = (PSQLException) NestedExceptionUtils.getMostSpecificCause(error);
      assertEquals("pk_object_group_revision", sqlCause.getServerErrorMessage().getConstraint());
    }
  }

  private static void insertGroup(JdbcTemplate jdbc, UUID source, boolean deleted) {
    jdbc.update(
        """
        INSERT INTO geo.object_group (source, group_key, name, locked, deleted_at)
        VALUES (?, ?, 'Alpha', true, CASE WHEN ? THEN now() END)
        """,
        source,
        KEY,
        deleted);
  }

  private static int countGroups(JdbcTemplate jdbc, UUID source) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM geo.object_group WHERE source = ?", Integer.class, source);
  }

  private static void migrateAll(DataSource dataSource) {
    Flyway.configure()
        .dataSource(dataSource)
        .baselineOnMigrate(true)
        .locations("classpath:db/migration")
        .placeholders(FLYWAY_PLACEHOLDERS)
        .load()
        .migrate();
  }
}
