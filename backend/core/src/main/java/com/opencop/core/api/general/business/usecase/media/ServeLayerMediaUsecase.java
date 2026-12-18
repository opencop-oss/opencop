// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.media;

import com.opencop.core.api.general.ports.gateway.media.IconImages;
import com.opencop.core.api.general.ports.gateway.media.LayerMediaRepository;
import com.opencop.core.api.general.ports.usecase.media.CachedIcon;
import com.opencop.core.api.general.ports.usecase.media.MediaNotFoundException;
import com.opencop.core.api.general.ports.usecase.media.MediaView;
import com.opencop.core.api.general.ports.usecase.media.RetrieveMedia;
import com.opencop.core.api.general.ports.usecase.media.ServeLayerMedia;
import com.opencop.core.api.iam.ports.usecase.access.layer.LayerManager;
import com.opencop.core.sdk.ports.audit.AuthzAccessDeniedException;
import com.opencop.core.sdk.ports.audit.AuthzReasonCode;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import java.util.Objects;
import java.util.UUID;
import org.springframework.http.HttpStatus;

/**
 * Serves a layer's media to whoever holds a role on the layer, whatever it is, or is a global
 * admin. Being one grants the media itself, whoever uploaded it: the layer holding it is what is
 * checked.
 */
public final class ServeLayerMediaUsecase implements ServeLayerMedia {

  private final LayerManager<?, ?> layers;
  private final LayerMediaRepository layerMedia;
  private final RetrieveMedia media;
  private final IconImages icons;

  public ServeLayerMediaUsecase(
      LayerManager<?, ?> layers,
      LayerMediaRepository layerMedia,
      RetrieveMedia media,
      IconImages icons) {
    this.layers = Objects.requireNonNull(layers, "layers");
    this.layerMedia = Objects.requireNonNull(layerMedia, "layerMedia");
    this.media = Objects.requireNonNull(media, "media");
    this.icons = Objects.requireNonNull(icons, "icons");
  }

  @Override
  public MediaView describe(UUID layerId, UUID mediaId, UUID userId, boolean isGlobalAdmin) {
    requireReadable(layerId, mediaId, userId, isGlobalAdmin);
    try {
      return media.getWithoutAccessCheck(mediaId);
    } catch (MediaNotFoundException _) {
      throw notFound();
    }
  }

  @Override
  public CachedIcon image(UUID layerId, UUID mediaId, UUID userId, boolean isGlobalAdmin) {
    requireReadable(layerId, mediaId, userId, isGlobalAdmin);
    return icons.get(mediaId);
  }

  /**
   * The layer must hold the media, not only admit the user: otherwise any member of one layer could
   * read another's media by guessing its id.
   */
  private void requireReadable(UUID layerId, UUID mediaId, UUID userId, boolean isGlobalAdmin) {
    if (!isGlobalAdmin && !isMember(layerId, userId)) {
      throw new AuthzAccessDeniedException(
          AuthzReasonCode.MISSING_SOURCE_OR_LAYER_ROLE, "You are not a member of this layer");
    }
    if (!layerMedia.exists(layerId, mediaId)) {
      throw notFound();
    }
  }

  private boolean isMember(UUID layerId, UUID userId) {
    return layers.getMemberRole(layerId, userId).isPresent();
  }

  private static GlobalOpenCopException notFound() {
    return new GlobalOpenCopException("Media not found", HttpStatus.NOT_FOUND);
  }
}
