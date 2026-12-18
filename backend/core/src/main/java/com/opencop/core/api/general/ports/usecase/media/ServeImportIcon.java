// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.usecase.media;

import java.util.UUID;

/** Serves an imported file's icon to whoever can read a layer or source linked to it. */
public interface ServeImportIcon {

  /**
   * The icon's image. To a user who can read no layer or source linked to it, or for media that is
   * no imported file's icon, it is not found: the answer never confirms that it exists.
   */
  CachedIcon get(UUID mediaId, UUID userId, boolean isGlobalAdmin);
}
