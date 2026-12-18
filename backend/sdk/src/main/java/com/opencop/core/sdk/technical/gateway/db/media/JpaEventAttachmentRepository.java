// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.media;

import com.opencop.core.sdk.ports.gateway.media.EventAttachmentAssociation;
import com.opencop.core.sdk.ports.gateway.media.EventAttachmentRepository;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class JpaEventAttachmentRepository implements EventAttachmentRepository {

  /** Every link in one statement, the ones there already skipped. */
  private static final String SAVE_ALL =
      """
      INSERT INTO event_attachment (source_id, object_id, attachment_id)
      SELECT * FROM unnest(?::uuid[], ?::text[], ?::uuid[])
      ON CONFLICT DO NOTHING
      """;

  private static final String UUID_TYPE = "uuid";
  private static final String TEXT_TYPE = "text";

  private final EventAttachmentJpaRepository jpa;
  private final JdbcTemplate jdbc;

  public JpaEventAttachmentRepository(EventAttachmentJpaRepository jpa, JdbcTemplate jdbc) {
    this.jpa = jpa;
    this.jdbc = jdbc;
  }

  @Override
  @Transactional(readOnly = true)
  public boolean exists(UUID sourceId, String objectId, UUID attachmentId) {
    return jpa.existsByIdSourceIdAndIdObjectIdAndIdAttachmentId(sourceId, objectId, attachmentId);
  }

  @Override
  @Transactional
  public void save(UUID sourceId, String objectId, UUID attachmentId) {
    jpa.save(new EventAttachmentEntity(new EventAttachmentId(sourceId, objectId, attachmentId)));
  }

  @Override
  @Transactional(readOnly = true)
  public List<UUID> findAttachmentIdsByObjectId(UUID sourceId, String objectId) {
    return jpa.findByIdSourceIdAndIdObjectId(sourceId, objectId).stream()
        .map(e -> e.getId().getAttachmentId())
        .toList();
  }

  @Override
  @Transactional(readOnly = true)
  public List<EventAttachmentAssociation> findAssociationsByAttachmentId(UUID attachmentId) {
    return jpa.findByIdAttachmentId(attachmentId).stream()
        .map(
            eventAttachment ->
                new EventAttachmentAssociation(
                    eventAttachment.getId().getSourceId(),
                    eventAttachment.getId().getObjectId(),
                    eventAttachment.getId().getAttachmentId()))
        .toList();
  }

  @Override
  @Transactional(readOnly = true)
  public int countAttachmentsByObjectId(UUID sourceId, String objectId) {
    return jpa.countByIdSourceIdAndIdObjectId(sourceId, objectId);
  }

  @Override
  @Transactional(readOnly = true)
  public Map<String, Set<UUID>> attachmentIdsByObjectId(
      UUID sourceId, Collection<String> objectIds) {
    var byObject = new HashMap<String, Set<UUID>>();
    if (objectIds.isEmpty()) {
      return byObject;
    }
    jpa.findByIdSourceIdAndIdObjectIdIn(sourceId, objectIds)
        .forEach(
            link ->
                byObject
                    .computeIfAbsent(link.getId().getObjectId(), _ -> new HashSet<>())
                    .add(link.getId().getAttachmentId()));
    return byObject;
  }

  @Override
  @Transactional
  public void saveAll(Collection<EventAttachmentAssociation> associations) {
    if (associations.isEmpty()) {
      return;
    }
    var sources = associations.stream().map(EventAttachmentAssociation::sourceId).toArray();
    var objects = associations.stream().map(EventAttachmentAssociation::objectId).toArray();
    var attachments = associations.stream().map(EventAttachmentAssociation::attachmentId).toArray();
    jdbc.update(
        connection -> {
          var statement = connection.prepareStatement(SAVE_ALL);
          statement.setArray(1, connection.createArrayOf(UUID_TYPE, sources));
          statement.setArray(2, connection.createArrayOf(TEXT_TYPE, objects));
          statement.setArray(3, connection.createArrayOf(UUID_TYPE, attachments));
          return statement;
        });
  }

  @Override
  @Transactional
  public void delete(UUID sourceId, String objectId, UUID attachmentId) {
    jpa.deleteByIdSourceIdAndIdObjectIdAndIdAttachmentId(sourceId, objectId, attachmentId);
  }
}
