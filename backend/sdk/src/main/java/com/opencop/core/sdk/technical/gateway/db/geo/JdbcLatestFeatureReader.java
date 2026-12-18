// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.geo;

import com.opencop.core.sdk.ports.gateway.geo.LatestFeatureReader;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.geojson.Feature;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

/**
 * Reads an object's latest stored revision from {@code geo.features}, the one a delete or a hide of
 * the object starts from.
 */
public final class JdbcLatestFeatureReader implements LatestFeatureReader {

  // JPA won't work here: geo.features rows are PostGIS geometry plus a jsonb payload read through
  // the feature row mapper; no entity exists for them. Latest by event time, as the live cache and
  // its hydration take it: rows persisted in one batch share their created_at, and an event can be
  // persisted after a newer one. The order matches geofeatures_source_object_playback_latest_idx,
  // so every read takes one index entry per object, however many revisions it has.
  private static final String LATEST_SQL =
      """
      SELECT * FROM geo.features
      WHERE source = :source AND object_id = :objectId
      ORDER BY COALESCE(start_at, created_at) DESC, created_at DESC, id DESC
      LIMIT 1
      """;

  // The single read, once per object: PostgreSQL has no loose index scan, so taking each object's
  // first row out of all of them would visit every revision the object ever had.
  private static final String LATEST_OF_MANY_SQL =
      """
      SELECT latest.* FROM unnest(ARRAY[:objectIds]::varchar[]) AS wanted(object_id)
      CROSS JOIN LATERAL (
        SELECT * FROM geo.features
        WHERE source = :source AND object_id = wanted.object_id
        ORDER BY COALESCE(start_at, created_at) DESC, created_at DESC, id DESC
        LIMIT 1
      ) latest
      """;

  /** How many objects one query reads, so a large import never builds one huge statement. */
  static final int MANY_BATCH = 500;

  private final NamedParameterJdbcTemplate jdbc;
  private final FeatureRowMapper featureRowMapper = new FeatureRowMapper();

  public JdbcLatestFeatureReader(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  /** The object's latest stored revision, or empty when none of the source's is stored. */
  public Optional<Feature> findLatest(UUID sourceId, String objectId) {
    return jdbc
        .query(LATEST_SQL, Map.of("source", sourceId, "objectId", objectId), featureRowMapper)
        .stream()
        .findFirst();
  }

  /** {@inheritDoc} Read a batch at a time. */
  @Override
  public Map<String, Feature> findLatest(UUID sourceId, Collection<String> objectIds) {
    var ids = List.copyOf(objectIds);
    var latest = new HashMap<String, Feature>();
    for (var from = 0; from < ids.size(); from += MANY_BATCH) {
      var batch = ids.subList(from, Math.min(from + MANY_BATCH, ids.size()));
      jdbc.query(
          LATEST_OF_MANY_SQL,
          Map.of("source", sourceId, "objectIds", batch),
          row -> {
            latest.put(row.getString("object_id"), featureRowMapper.mapRow(row, row.getRow()));
          });
    }
    return latest;
  }
}
