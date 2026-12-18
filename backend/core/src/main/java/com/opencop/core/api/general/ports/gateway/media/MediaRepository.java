// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.gateway.media;

import com.opencop.core.api.general.ports.usecase.media.MediaListFilter;
import com.opencop.core.api.general.ports.usecase.media.MediaPage;
import com.opencop.core.sdk.model.media.MediaRecord;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface MediaRepository {

  MediaRecord save(MediaRecord mediaRecord);

  Optional<MediaRecord> findById(UUID id);

  Optional<MediaRecord> findByIdForUpdate(UUID id);

  MediaPage list(int page, int size, MediaListFilter filter);

  /** Deletes the file, its thumbnails, and their event and layer links, in one transaction. */
  void deleteById(UUID id);

  List<MediaRecord> findThumbnailsOf(UUID originalMediaId);

  /** Marks an uploaded file servable. */
  void markReady(UUID id);

  /** Files still {@code UPLOADING} that were requested before the cutoff, oldest first. */
  List<MediaRecord> findUploadingBefore(Instant before, int limit);

  boolean existsByBlobKeyExcludingIds(String blobKey, Collection<UUID> excludedIds);
}
