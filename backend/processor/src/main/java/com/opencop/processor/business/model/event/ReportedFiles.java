// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.event;

import com.opencop.core.sdk.ports.integration.connection.media.MediaAttachment;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * The files a source keeps that a capability of its integration attached to the source's objects,
 * in the order it attached them.
 *
 * @param integrationId the integration of the capability that attached them, which the source must
 *     still be bound to
 */
public record ReportedFiles(UUID source, UUID integrationId, List<MediaAttachment> attachments) {

  public ReportedFiles {
    Objects.requireNonNull(source, "source");
    Objects.requireNonNull(integrationId, "integrationId");
    attachments = List.copyOf(Objects.requireNonNull(attachments, "attachments"));
  }
}
