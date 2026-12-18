// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.media;

import com.opencop.core.api.general.ports.gateway.authorization.ConnectionAuthorization;
import com.opencop.core.api.general.ports.gateway.media.IconImages;
import com.opencop.core.api.general.ports.usecase.media.CachedIcon;
import com.opencop.core.api.general.ports.usecase.media.ServeImportIcon;
import com.opencop.core.sdk.model.media.IconOwner;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.gateway.iam.LayerAccessRepository;
import com.opencop.core.sdk.ports.gateway.media.IconOwners;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.springframework.http.HttpStatus;

/**
 * Serves an imported file's icon to whoever can read one of the layers or sources linked to it: a
 * member of such a layer, a user who sees such a source, or a global admin. Its readers are its
 * owners', so letting another layer or source hold an icon is linking it there. To anyone else, as
 * for media that is no imported file's icon, it is not found.
 */
public final class ServeImportIconUsecase implements ServeImportIcon {

  private final IconOwners iconOwners;
  private final LayerAccessRepository layerAccess;
  private final ConnectionAuthorization sourceAccess;
  private final IconImages icons;

  /**
   * @param layerAccess who has a role on a layer
   * @param icons reads an icon's image by its id, cached
   */
  public ServeImportIconUsecase(
      IconOwners iconOwners,
      LayerAccessRepository layerAccess,
      ConnectionAuthorization sourceAccess,
      IconImages icons) {
    this.iconOwners = Objects.requireNonNull(iconOwners, "iconOwners");
    this.layerAccess = Objects.requireNonNull(layerAccess, "layerAccess");
    this.sourceAccess = Objects.requireNonNull(sourceAccess, "sourceAccess");
    this.icons = Objects.requireNonNull(icons, "icons");
  }

  @Override
  public CachedIcon get(UUID mediaId, UUID userId, boolean isGlobalAdmin) {
    if (!isReadableThroughAnOwner(iconOwners.of(mediaId), userId, isGlobalAdmin)) {
      throw new GlobalOpenCopException("Icon not found", HttpStatus.NOT_FOUND);
    }
    return icons.get(mediaId);
  }

  /**
   * Whether the user reads one of its owners, decided for all of them at once: one read of the
   * user's roles on its layers, any role reading a layer, and one of the sources the user sees. So
   * an icon linked to many layers and sources costs a request no more than one linked to a few.
   */
  private boolean isReadableThroughAnOwner(
      List<IconOwner> owners, UUID userId, boolean isGlobalAdmin) {
    if (owners.isEmpty()) {
      return false;
    }
    if (isGlobalAdmin) {
      return true;
    }
    var layers = new HashSet<UUID>();
    var sources = new HashSet<UUID>();
    for (var owner : owners) {
      switch (owner) {
        case IconOwner.Layer layer -> layers.add(layer.id());
        case IconOwner.Source source -> sources.add(source.id());
      }
    }
    return !layerAccess.userRoles(userId, layers).isEmpty()
        || sourceAccess.canReadAny(sources, userId, false);
  }
}
