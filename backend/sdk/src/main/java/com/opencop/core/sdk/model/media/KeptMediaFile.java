// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.media;

import java.util.Objects;
import java.util.UUID;

/**
 * A file the media store holds, kept under an id its content names, as its media rows record it.
 *
 * @param filename the name it was kept under, as its row records it
 * @param attributes what the file's kind records about it, such as an image's size; null when
 *     nothing is known
 */
public record KeptMediaFile(
    UUID id,
    String blobKey,
    String filename,
    MediaContentType contentType,
    long sizeBytes,
    String mimeType,
    MediaAttributes attributes) {

  public KeptMediaFile {
    Objects.requireNonNull(id, "id");
    Objects.requireNonNull(blobKey, "blobKey");
    Objects.requireNonNull(filename, "filename");
    Objects.requireNonNull(contentType, "contentType");
    Objects.requireNonNull(mimeType, "mimeType");
  }
}
