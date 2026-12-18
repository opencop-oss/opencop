// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.media;

import com.opencop.core.api.general.ports.gateway.media.IconImages;
import com.opencop.core.api.general.ports.gateway.media.MediaRepository;
import com.opencop.core.api.general.ports.usecase.media.CachedIcon;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import java.util.Objects;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.HttpStatus;

/** Reads an icon's image from the media store, kept in the {@code iconImages} cache. */
public class CachedIconImages implements IconImages {

  private static final Logger log = LoggerFactory.getLogger(CachedIconImages.class);

  private static final String UNKNOWN_MIME_TYPE = "application/octet-stream";

  private final MediaRepository mediaRepository;
  private final MediaStore mediaStore;

  public CachedIconImages(MediaRepository mediaRepository, MediaStore mediaStore) {
    this.mediaRepository = Objects.requireNonNull(mediaRepository, "mediaRepository");
    this.mediaStore = Objects.requireNonNull(mediaStore, "mediaStore");
  }

  @Override
  @Cacheable(value = "iconImages", key = "#mediaId.toString()")
  public CachedIcon get(UUID mediaId) {
    var mediaRecord =
        mediaRepository
            .findById(mediaId)
            .orElseThrow(
                () ->
                    new GlobalOpenCopException(
                        "Media not found: " + mediaId, HttpStatus.NOT_FOUND));

    var bytes = mediaStore.download(mediaRecord.blobKey());
    var mimeType = mediaRecord.mimeType() != null ? mediaRecord.mimeType() : UNKNOWN_MIME_TYPE;
    log.debug("Downloaded icon for media {}: {} bytes, type={}", mediaId, bytes.length, mimeType);
    return new CachedIcon(bytes, mimeType, mediaRecord.originalFilename());
  }
}
