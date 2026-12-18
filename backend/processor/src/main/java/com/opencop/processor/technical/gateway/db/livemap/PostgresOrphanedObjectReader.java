// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.gateway.db.livemap;

import com.opencop.core.sdk.technical.gateway.db.geo.FeatureRowMapper;
import com.opencop.processor.business.model.livemap.OrphanedObjects;
import com.opencop.processor.ports.gateway.livemap.OrphanedObjectReader;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.geojson.Feature;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * Reads the objects a raw batch asked to hide that may leave the live map, and their latest stored
 * revisions, in one statement however many records asked.
 */
@Repository
public class PostgresOrphanedObjectReader implements OrphanedObjectReader {

  // JPA won't work here: the asked objects are bound as two unnest arrays, anti-joined with the
  // memberships and the import record, and each orphan's latest revision is read laterally from
  // geo.features, all in one statement. Both anti-joins take the (source, object_id) indexes, one
  // entry per object, and the lateral read takes one entry of
  // geofeatures_source_object_playback_latest_idx per orphan, latest by event time as
  // JdbcLatestFeatureReader reads it. Every membership counts, whether or not the host holds its
  // group: one recorded before the integration creates its group keeps its object.
  private static final String ORPHANED_SQL =
      """
      WITH orphaned AS (
        SELECT asked.source, asked.object_id
        FROM unnest(?::uuid[], ?::varchar[]) AS asked(source, object_id)
        WHERE NOT EXISTS (
          SELECT 1 FROM geo.object_group_membership membership
          WHERE membership.source = asked.source AND membership.object_id = asked.object_id
        )
        AND NOT EXISTS (
          SELECT 1 FROM geo.import_object imported
          WHERE imported.source_id = asked.source AND imported.object_id = asked.object_id
        )
      )
      SELECT orphaned.source, orphaned.object_id, latest.payload
      FROM orphaned
      LEFT JOIN LATERAL (
        SELECT feature.payload FROM geo.features feature
        WHERE feature.source = orphaned.source AND feature.object_id = orphaned.object_id
        ORDER BY COALESCE(feature.start_at, feature.created_at) DESC,
          feature.created_at DESC, feature.id DESC
        LIMIT 1
      ) latest ON true
      """;

  private static final String SOURCE_COLUMN = "source";
  private static final String OBJECT_ID_COLUMN = "object_id";
  private static final String PAYLOAD_COLUMN = "payload";
  private static final String UUID_ARRAY_TYPE = "uuid";
  private static final String VARCHAR_ARRAY_TYPE = "varchar";

  private final JdbcTemplate jdbcTemplate;
  private final FeatureRowMapper featureRowMapper = new FeatureRowMapper();

  public PostgresOrphanedObjectReader(JdbcTemplate jdbcTemplate) {
    this.jdbcTemplate = jdbcTemplate;
  }

  @Override
  public Map<UUID, OrphanedObjects> orphaned(Map<UUID, Set<String>> asked) {
    var sources = new ArrayList<UUID>();
    var objectIds = new ArrayList<String>();
    asked.forEach(
        (sourceId, ofSource) ->
            ofSource.forEach(
                objectId -> {
                  sources.add(sourceId);
                  objectIds.add(objectId);
                }));
    if (objectIds.isEmpty()) {
      return Map.of();
    }
    var orphanIds = new LinkedHashMap<UUID, Set<String>>();
    var stored = new HashMap<UUID, Map<String, Feature>>();
    jdbcTemplate.query(
        connection -> {
          var statement = connection.prepareStatement(ORPHANED_SQL);
          statement.setArray(1, connection.createArrayOf(UUID_ARRAY_TYPE, sources.toArray()));
          statement.setArray(2, connection.createArrayOf(VARCHAR_ARRAY_TYPE, objectIds.toArray()));
          return statement;
        },
        row -> {
          var sourceId = row.getObject(SOURCE_COLUMN, UUID.class);
          var objectId = row.getString(OBJECT_ID_COLUMN);
          orphanIds.computeIfAbsent(sourceId, _ -> new LinkedHashSet<>()).add(objectId);
          if (row.getString(PAYLOAD_COLUMN) != null) {
            stored
                .computeIfAbsent(sourceId, _ -> new HashMap<>())
                .put(objectId, featureRowMapper.mapRow(row, row.getRow()));
          }
        });
    var orphaned = new LinkedHashMap<UUID, OrphanedObjects>();
    orphanIds.forEach(
        (sourceId, ofSource) ->
            orphaned.put(
                sourceId, new OrphanedObjects(ofSource, stored.getOrDefault(sourceId, Map.of()))));
    return orphaned;
  }
}
