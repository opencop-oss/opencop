// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.gateway.media;

import com.opencop.core.api.general.ports.usecase.media.CachedIcon;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import java.util.UUID;

/**
 * Reads an icon's image by its id, cached. It checks nothing about who asks: its caller has decided
 * who may read the icon.
 */
public interface IconImages {

  /**
   * @throws GlobalOpenCopException not found, for media that does not exist
   */
  CachedIcon get(UUID mediaId);
}
