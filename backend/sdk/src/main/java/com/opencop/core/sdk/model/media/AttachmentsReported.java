// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.media;

import com.opencop.core.sdk.ports.integration.connection.media.MediaAttachment;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Files a source keeps that a capability attached to its objects. Connect publishes them on the raw
 * topic under the source's key, so the processor links them in order with the source's own
 * messages. Its type header, which only the host sets, tells them apart from anything the
 * connection received. The source travels in the record's {@code opencop-source-id} header, as for
 * every raw record, and names each file with its SHA-256: a record can only name its own source's
 * files.
 *
 * <p>Its fields are the record's stable wire names: a record already in a topic or a dead-letter
 * topic must still be read when a class moves.
 *
 * @param integrationId the integration whose capability attached the files
 */
public record AttachmentsReported(UUID integrationId, List<Attachment> attachments) {

  public AttachmentsReported {
    Objects.requireNonNull(integrationId, "integrationId");
    attachments = List.copyOf(Objects.requireNonNull(attachments, "attachments"));
  }

  public static AttachmentsReported of(UUID integrationId, List<MediaAttachment> attached) {
    return new AttachmentsReported(
        integrationId,
        attached.stream()
            .map(attachment -> new Attachment(attachment.objectId(), attachment.sha256()))
            .toList());
  }

  /**
   * The attachments as they were reported, checked as a capability's are: one the host cannot read
   * fails the whole record.
   *
   * @throws IllegalArgumentException when an attachment names no object or no SHA-256
   */
  public List<MediaAttachment> mediaAttachments() {
    return attachments.stream()
        .map(attachment -> new MediaAttachment(attachment.objectId(), attachment.sha256()))
        .toList();
  }

  /** One file attached to one object. */
  public record Attachment(String objectId, String sha256) {}
}
