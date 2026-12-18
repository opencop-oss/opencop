// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.usecase.media;

import java.util.UUID;

/**
 * Serves the media a layer holds, such as its icons, to the layer's members and to global admins.
 * Anyone else is refused, and media the layer does not hold is not found.
 */
public interface ServeLayerMedia {

  /** What the media is, with a link to download it. */
  MediaView describe(UUID layerId, UUID mediaId, UUID userId, boolean isGlobalAdmin);

  /** The media's image, cached. */
  CachedIcon image(UUID layerId, UUID mediaId, UUID userId, boolean isGlobalAdmin);
}
