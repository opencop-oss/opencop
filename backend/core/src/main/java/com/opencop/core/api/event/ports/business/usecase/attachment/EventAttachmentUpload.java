// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.event.ports.business.usecase.attachment;

import java.util.UUID;

/**
 * Where the browser sends a started attachment's bytes, with a {@code PUT} carrying {@code
 * x-ms-blob-type: BlockBlob} and the given {@code Content-Type}, which the file is later served
 * with. Each URL can create its file once and expires in minutes.
 *
 * @param id the attachment, to complete once the bytes are sent
 * @param thumbnail null when no thumbnail was planned
 */
public record EventAttachmentUpload(
    UUID id, String uploadUrl, String contentType, ThumbnailUpload thumbnail) {

  public record ThumbnailUpload(UUID id, String uploadUrl, String contentType) {}
}
