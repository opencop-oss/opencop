// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.gateway.db.dataimport;

import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.processor.business.model.dataimport.ImportKey;
import com.opencop.processor.ports.gateway.dataimport.ImportRecordStore;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/**
 * The import records in {@code geo.import_object}, one row per object an import produced, kept with
 * SQL rather than entities: a batch records or forgets any number of rows in one statement each,
 * passing them as PostgreSQL arrays ({@code unnest}, {@code ANY}), and a row recorded already is
 * left as it is ({@code ON CONFLICT DO NOTHING}). Nothing reads one row on its own, so the table
 * has no entity: its one read is the object ids of an import.
 */
@Repository
public class PostgresImportRecordStore implements ImportRecordStore {

  private static final String OBJECT_IDS_SQL =
      "SELECT object_id FROM geo.import_object WHERE source_id = ? AND import_id = ?";

  private static final String FORGET_IMPORTS_SQL =
      """
      DELETE FROM geo.import_object stored
      USING unnest(?::uuid[], ?::uuid[]) AS forgotten(source_id, import_id)
      WHERE stored.source_id = forgotten.source_id AND stored.import_id = forgotten.import_id
      """;

  private static final String RECORD_SQL =
      """
      INSERT INTO geo.import_object (source_id, import_id, object_id)
      SELECT * FROM unnest(?::uuid[], ?::uuid[], ?::varchar[])
      ON CONFLICT DO NOTHING
      """;

  private static final String FORGET_OBJECTS_SQL =
      """
      DELETE FROM geo.import_object
      WHERE source_id = ? AND import_id = ? AND object_id = ANY(?::varchar[])
      """;

  private static final String UUID_ARRAY_TYPE = "uuid";
  private static final String VARCHAR_ARRAY_TYPE = "varchar";

  private final JdbcTemplate jdbcTemplate;
  private final ConnectionWriteGuard guard;

  public PostgresImportRecordStore(JdbcTemplate jdbcTemplate, ConnectionWriteGuard guard) {
    this.jdbcTemplate = jdbcTemplate;
    this.guard = guard;
  }

  @Override
  public Set<String> objectIds(UUID sourceId, UUID importId) {
    return new LinkedHashSet<>(
        jdbcTemplate.queryForList(OBJECT_IDS_SQL, String.class, sourceId, importId));
  }

  @Override
  @Transactional
  public void recordWrites(Set<UUID> sources, BatchWrites writes) {
    var held = new LinkedHashMap<UUID, Optional<HeldConnection>>();
    sources.forEach(source -> held.put(source, guard.hold(source)));
    var given = writes.given(held);
    if (!given.forgotten().isEmpty()) {
      forgetImports(given.forgotten());
    }
    if (!given.recorded().isEmpty()) {
      insertRows(given.recorded());
    }
  }

  @Override
  public void forget(UUID sourceId, UUID importId, Collection<String> objectIds) {
    jdbcTemplate.update(
        connection -> {
          var statement = connection.prepareStatement(FORGET_OBJECTS_SQL);
          statement.setObject(1, sourceId);
          statement.setObject(2, importId);
          statement.setArray(3, connection.createArrayOf(VARCHAR_ARRAY_TYPE, objectIds.toArray()));
          return statement;
        });
  }

  private void forgetImports(Set<ImportKey> imports) {
    var sources = new ArrayList<UUID>();
    var importIds = new ArrayList<UUID>();
    imports.forEach(
        key -> {
          sources.add(key.sourceId());
          importIds.add(key.importId());
        });
    jdbcTemplate.update(
        connection -> {
          var statement = connection.prepareStatement(FORGET_IMPORTS_SQL);
          statement.setArray(1, connection.createArrayOf(UUID_ARRAY_TYPE, sources.toArray()));
          statement.setArray(2, connection.createArrayOf(UUID_ARRAY_TYPE, importIds.toArray()));
          return statement;
        });
  }

  /** Every row the batch records, in one statement. */
  private void insertRows(Map<ImportKey, Set<String>> recorded) {
    var sources = new ArrayList<UUID>();
    var importIds = new ArrayList<UUID>();
    List<String> objectIds = new ArrayList<>();
    recorded.forEach(
        (key, objects) ->
            objects.forEach(
                objectId -> {
                  sources.add(key.sourceId());
                  importIds.add(key.importId());
                  objectIds.add(objectId);
                }));
    jdbcTemplate.update(
        connection -> {
          var statement = connection.prepareStatement(RECORD_SQL);
          statement.setArray(1, connection.createArrayOf(UUID_ARRAY_TYPE, sources.toArray()));
          statement.setArray(2, connection.createArrayOf(UUID_ARRAY_TYPE, importIds.toArray()));
          statement.setArray(3, connection.createArrayOf(VARCHAR_ARRAY_TYPE, objectIds.toArray()));
          return statement;
        });
  }
}
