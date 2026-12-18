// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.record;

import com.opencop.core.sdk.business.model.integration.connection.extension.ConnectionRecord;
import com.opencop.core.sdk.business.model.integration.connection.extension.RecordScope;
import com.opencop.core.sdk.ports.gateway.record.ConnectionRecordGateway;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * The records extensions keep on connections, as every host writer stores them: Core's extension
 * operations and Connect's tasks alike. A write joins the caller's transaction, in which the caller
 * holds the connection through the host's write guard.
 */
public final class JdbcConnectionRecordGateway implements ConnectionRecordGateway {

  private static final TypeReference<Map<String, Object>> DOCUMENT = new TypeReference<>() {};
  private static final String COLLECTION = "collection";
  private static final String SOURCE_ID = "sourceId";

  private static final String EXISTS =
      "SELECT EXISTS (SELECT 1 FROM profiles.connection_integration_records"
          + " WHERE source_id = :sourceId)";
  private static final String COLUMNS =
      """
      collection, record_key, document::text AS document, revision,
      created_at, created_by, updated_at, updated_by
      """;
  private static final String IN_SCOPE =
      """
      source_id = :sourceId AND integration_id = :integrationId AND extension_id = :extensionId
      """;
  private static final String FIND =
      "SELECT "
          + COLUMNS
          + " FROM profiles.connection_integration_records WHERE "
          + IN_SCOPE
          + " AND collection = :collection AND record_key = :key";
  private static final String LIST =
      "SELECT "
          + COLUMNS
          + " FROM profiles.connection_integration_records WHERE "
          + IN_SCOPE
          + " AND collection = :collection ORDER BY record_key";
  private static final String COUNT =
      "SELECT count(*) FROM profiles.connection_integration_records WHERE " + IN_SCOPE;
  private static final String SAVE =
      """
      INSERT INTO profiles.connection_integration_records
          (source_id, integration_id, extension_id, collection, record_key, document, revision,
           created_by, updated_by)
      VALUES (:sourceId, :integrationId, :extensionId, :collection, :key,
              CAST(:document AS jsonb), :revision, :userId, :userId)
      ON CONFLICT (source_id, extension_id, collection, record_key) DO UPDATE
         SET document = EXCLUDED.document, revision = EXCLUDED.revision,
             updated_at = now(), updated_by = EXCLUDED.updated_by
      RETURNING
      """
          + COLUMNS;
  private static final String DELETE =
      "DELETE FROM profiles.connection_integration_records WHERE "
          + IN_SCOPE
          + " AND collection = :collection AND record_key = :key";

  private final NamedParameterJdbcTemplate jdbc;
  private final ObjectMapper mapper;

  public JdbcConnectionRecordGateway(NamedParameterJdbcTemplate jdbc, ObjectMapper mapper) {
    this.jdbc = jdbc;
    this.mapper = mapper;
  }

  @Override
  public boolean existsFor(UUID sourceId) {
    return Boolean.TRUE.equals(
        jdbc.queryForObject(EXISTS, Map.of(SOURCE_ID, sourceId), Boolean.class));
  }

  @Override
  public Optional<ConnectionRecord> find(RecordScope scope, String collection, String key) {
    return jdbc.query(FIND, keyed(scope, collection, key), this::toRecord).stream().findFirst();
  }

  @Override
  public List<ConnectionRecord> list(RecordScope scope, String collection) {
    return jdbc.query(LIST, scoped(scope).addValue(COLLECTION, collection), this::toRecord);
  }

  @Override
  public long count(RecordScope scope) {
    var count = jdbc.queryForObject(COUNT, scoped(scope), Long.class);
    return count == null ? 0 : count;
  }

  @Override
  public long storedSize(Map<String, Object> document) {
    return mapper.writeValueAsBytes(document).length;
  }

  @Override
  public ConnectionRecord save(
      RecordScope scope,
      String collection,
      String key,
      Map<String, Object> document,
      long revision,
      UUID userId) {
    return jdbc.queryForObject(
        SAVE,
        keyed(scope, collection, key)
            .addValue("document", mapper.writeValueAsString(document))
            .addValue("revision", revision)
            .addValue("userId", userId),
        this::toRecord);
  }

  @Override
  public void delete(RecordScope scope, String collection, String key) {
    jdbc.update(DELETE, keyed(scope, collection, key));
  }

  private static MapSqlParameterSource scoped(RecordScope scope) {
    return new MapSqlParameterSource()
        .addValue(SOURCE_ID, scope.sourceId())
        .addValue("integrationId", scope.integrationId())
        .addValue("extensionId", scope.extensionId());
  }

  private static MapSqlParameterSource keyed(RecordScope scope, String collection, String key) {
    return scoped(scope).addValue(COLLECTION, collection).addValue("key", key);
  }

  private ConnectionRecord toRecord(ResultSet row, int rowNumber) throws SQLException {
    return new ConnectionRecord(
        row.getString(COLLECTION),
        row.getString("record_key"),
        mapper.readValue(row.getString("document"), DOCUMENT),
        row.getLong("revision"),
        row.getObject("created_at", OffsetDateTime.class).toInstant(),
        row.getObject("created_by", UUID.class),
        row.getObject("updated_at", OffsetDateTime.class).toInstant(),
        row.getObject("updated_by", UUID.class));
  }
}
