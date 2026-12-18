// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.usecase.media;

import com.opencop.core.sdk.model.media.MediaAccess;
import com.opencop.core.sdk.model.media.MediaRecord;
import com.opencop.core.sdk.model.media.MediaUsage;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import java.time.Duration;
import java.util.UUID;

/**
 * Media whose bytes the browser sends straight to storage: core records the file, hands out a
 * create-only upload URL, and checks what arrived before the file is served.
 */
public interface DirectMediaUpload {

  /**
   * Saves an {@code UPLOADING} record for a file that hasn't been sent yet. Join a surrounding
   * transaction so the record and whatever references it are saved together.
   *
   * @param declaredSizeBytes the size the uploader says it will send
   * @param thumbnailOf the original's id when this is its thumbnail, else null
   * @throws GlobalOpenCopException 400 when the file's name or size isn't accepted
   */
  MediaRecord reserve(
      UUID userId,
      String originalFilename,
      long declaredSizeBytes,
      MediaAccess access,
      UUID thumbnailOf,
      MediaUsage usage);

  /** A short-lived URL the browser can send the reserved file's bytes to, once. */
  String uploadUrl(MediaRecord reserved);

  /**
   * The upload, when it is the caller's own. Changes nothing.
   *
   * @throws GlobalOpenCopException 404 when there is no such file, 403 for another user
   */
  MediaRecord requireOwnUpload(UUID mediaId, UUID uploaderId);

  /**
   * Deletes the caller's upload and its thumbnails if it is still {@code UPLOADING}, checked under
   * a row lock so a concurrent completion can't be undone.
   *
   * @return whether it was deleted
   */
  boolean discardPending(UUID mediaId, UUID uploaderId);

  /**
   * Marks the file and its thumbnails {@code READY} once the browser reports its upload finished.
   * Storage isn't consulted. An already ready file is returned as it is.
   *
   * @param uploaderId the user completing the upload, who must be the one who reserved it
   * @throws GlobalOpenCopException 404 when there is no such file, 403 for another user
   */
  MediaRecord complete(UUID mediaId, UUID uploaderId);

  /**
   * Deletes files still {@code UPLOADING} long after they were reserved, with their blobs.
   *
   * @return how many were deleted
   */
  int deleteAbandoned(Duration olderThan, int limit);
}
