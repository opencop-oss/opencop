// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.db.connection;

import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.model.connection.add.TransportKind;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.datasource.AccessMode;
import com.opencop.core.sdk.model.datasource.DataSource;
import com.opencop.core.sdk.model.datasource.KafkaDataSource;
import com.opencop.core.sdk.model.datasource.SocketDataSource;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.RowMapper;
import tools.jackson.databind.ObjectMapper;

/**
 * Maps a data source row. A socket connection whose stored setup cannot be read maps to null, with
 * a warning naming it once, so that one corrupt row cannot break the reads of every other source.
 */
class DataSourceRowMapper implements RowMapper<DataSource> {

  private static final Logger log = LoggerFactory.getLogger(DataSourceRowMapper.class);

  private final ObjectMapper objectMapper;
  private final Set<UUID> reportedUnreadable = ConcurrentHashMap.newKeySet();

  DataSourceRowMapper(ObjectMapper objectMapper) {
    this.objectMapper = objectMapper;
  }

  @Override
  public DataSource mapRow(ResultSet result, int rowNum) throws SQLException {
    var provider = TransportKind.valueOf(result.getString("provider"));

    var id = result.getObject("id", UUID.class);
    var name = result.getString("name");
    var tenant = result.getString("tenant");
    var ingressMapperId = result.getObject("ingress_mapper_id", UUID.class);
    var integration = integrationReference(result);
    var enabled = result.getBoolean("enabled");
    var archivedAt = toInstant(result.getObject("archived_at", OffsetDateTime.class));
    var archivedBy = result.getObject("archived_by", UUID.class);
    var createdAt = toInstant(result.getObject("created_at", OffsetDateTime.class));
    var createdBy = result.getObject("created_by", UUID.class);
    var updatedAt = toInstant(result.getObject("updated_at", OffsetDateTime.class));
    var updatedBy = result.getObject("updated_by", UUID.class);
    var lastEventAt = toInstant(result.getObject("last_event_at", OffsetDateTime.class));
    var access = AccessMode.fromString(result.getString("access"));
    var defaultVisible = result.getBoolean("default_visible");

    return switch (provider) {
      case KAFKA -> {
        var specJson = result.getString("connection_spec");
        String topicName = null;
        String username = null;
        String brokerProvider = null;
        if (specJson != null) {
          var node = objectMapper.readTree(specJson);
          topicName = node.path("topicName").asText(null);
          username = node.path("username").asText(null);
          brokerProvider = node.path("brokerProvider").asText(null);
        }
        yield new KafkaDataSource(
            id,
            name,
            tenant,
            topicName,
            username,
            ingressMapperId,
            integration,
            access,
            enabled,
            archivedAt,
            archivedBy,
            createdAt,
            createdBy,
            updatedAt,
            updatedBy,
            lastEventAt,
            brokerProvider,
            defaultVisible);
      }
      case TCP, UDP, RTSP -> {
        var spec = readableSpec(id, result.getString("connection_spec"));
        if (spec == null) {
          yield null;
        }
        yield new SocketDataSource(
            id,
            name,
            tenant,
            spec,
            ingressMapperId,
            result.getObject("egress_mapper_id", UUID.class),
            integration,
            access,
            enabled,
            result.getString("assigned_instance"),
            archivedAt,
            archivedBy,
            createdAt,
            createdBy,
            updatedAt,
            updatedBy,
            lastEventAt,
            defaultVisible);
      }
    };
  }

  private static Instant toInstant(OffsetDateTime odt) {
    return odt != null ? odt.toInstant() : null;
  }

  private static IntegrationConnectionSchemaReference integrationReference(ResultSet result)
      throws SQLException {
    var integrationId = result.getObject("integration_id", UUID.class);
    if (integrationId == null) {
      return null;
    }
    return new IntegrationConnectionSchemaReference(
        integrationId, result.getObject("connection_schema_version", Integer.class));
  }

  /** The connection's stored setup, or null when it is not a setup that can be read. */
  private ConnectionSpec readableSpec(UUID id, String json) {
    if (json == null) {
      reportUnreadable(id, null);
      return null;
    }
    try {
      var spec = objectMapper.readValue(json, ConnectionSpec.class);
      if (spec == null) {
        reportUnreadable(id, null);
      }
      return spec;
    } catch (RuntimeException e) {
      reportUnreadable(id, e);
      return null;
    }
  }

  private void reportUnreadable(UUID id, RuntimeException cause) {
    if (reportedUnreadable.add(id)) {
      log.warn(
          "Connection {} has a stored setup that cannot be read; it is left out until it is deleted",
          id,
          cause);
    }
  }
}
