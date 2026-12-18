// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.event.ports.business.usecase.attachment;

import com.opencop.core.api.general.ports.usecase.media.AttachmentView;

/**
 * File attachments the browser uploads straight to storage: {@link #start} records the attachment
 * and returns where to send the bytes, {@link #complete} checks what arrived and makes it servable.
 * Until then the attachment is listed with its status and no URL.
 */
public interface UploadEventAttachment {

  EventAttachmentUpload start(StartEventAttachmentUploadCommand command);

  /**
   * Rejected files are deleted along with the attachment, and the rejection is rethrown with its
   * reason.
   */
  AttachmentView complete(CompleteEventAttachmentUploadCommand command);
}
