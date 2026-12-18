// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.gateway.hostrecord;

import com.opencop.core.sdk.model.dataimport.ImportInstruction;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.ports.integration.connection.media.MediaAttachment;
import java.util.List;
import java.util.UUID;

/**
 * Publishes the host's own records about a connection's source, in order with what the connection
 * received: the processor applies them to the source rather than handing them to its mapper. Each
 * returns once the broker acknowledged the record, and throws when it did not. A record larger than
 * one record carries is refused with an {@link IllegalArgumentException}, and nothing is sent.
 */
public interface HostRecordPublisher {

  /**
   * Publishes the Group Changes a capability reported, together, as one record.
   *
   * @param integrationId the integration whose capability reported the changes, which the processor
   *     records them for only while the connection is bound to it
   */
  void reportGroupChanges(UUID sourceId, UUID integrationId, List<GroupChange> changes);

  /**
   * Publishes an instruction about one of the source's imports, after what was published before.
   */
  void instruct(UUID sourceId, ImportInstruction instruction);

  /**
   * Publishes the files a capability attached to the source's objects, together, as one record.
   *
   * @param integrationId the integration whose capability attached them, which the processor links
   *     them for only while the connection is bound to it
   */
  void reportAttachments(UUID sourceId, UUID integrationId, List<MediaAttachment> attachments);
}
