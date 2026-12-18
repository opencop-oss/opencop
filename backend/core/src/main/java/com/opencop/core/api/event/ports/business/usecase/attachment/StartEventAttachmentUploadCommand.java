// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.event.ports.business.usecase.attachment;

import com.opencop.core.sdk.technical.security.OpenCopPrincipal;
import java.util.UUID;

/**
 * @param thumbnail the preview the browser generated, or null when it couldn't make one
 */
public record StartEventAttachmentUploadCommand(
    OpenCopPrincipal authentication,
    UUID sourceId,
    String objectId,
    PlannedFile original,
    PlannedFile thumbnail) {

  public UUID userId() {
    return authentication.internalUserId();
  }

  /** A file the browser is about to send, as it describes it. */
  public record PlannedFile(String filename, long sizeBytes) {}
}
