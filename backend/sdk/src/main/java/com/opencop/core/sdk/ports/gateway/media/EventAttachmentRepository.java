// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.media;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

public interface EventAttachmentRepository {

  boolean exists(UUID sourceId, String objectId, UUID attachmentId);

  void save(UUID sourceId, String objectId, UUID attachmentId);

  List<UUID> findAttachmentIdsByObjectId(UUID sourceId, String objectId);

  List<EventAttachmentAssociation> findAssociationsByAttachmentId(UUID attachmentId);

  int countAttachmentsByObjectId(UUID sourceId, String objectId);

  /**
   * The attachments each of the source's objects has, in one read, by object id; an object with
   * none is absent.
   */
  Map<String, Set<UUID>> attachmentIdsByObjectId(UUID sourceId, Collection<String> objectIds);

  /** Links each attachment to its object, in one statement, adding none it has already. */
  void saveAll(Collection<EventAttachmentAssociation> associations);

  void delete(UUID sourceId, String objectId, UUID attachmentId);
}
