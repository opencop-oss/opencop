// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.media;

import com.opencop.core.sdk.model.media.IconOwner;
import java.util.List;
import java.util.UUID;

/** Which layers and sources an imported file's icon is linked to, whose readers may read it. */
public interface IconOwners {

  /** The owners of the icon; none for media that is no imported file's icon. */
  List<IconOwner> of(UUID mediaId);
}
