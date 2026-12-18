// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.media;

import java.util.Objects;
import java.util.UUID;

/**
 * An image an imported archive bundles, read as an icon of the layer or source the archive was
 * imported into, and not kept yet.
 *
 * @param path where the archive holds it
 * @param mediaId the icon it is kept as: one per image, named by its content, whoever imported it;
 *     each layer or source holding it is a link to it
 * @param contentType its media type
 * @param bytes the image
 * @param widthPx its width in pixels, or null when it cannot be read
 * @param heightPx its height in pixels, or null when it cannot be read
 */
public record BundledIcon(
    String path,
    UUID mediaId,
    String contentType,
    byte[] bytes,
    Integer widthPx,
    Integer heightPx) {

  public BundledIcon {
    Objects.requireNonNull(path, "path");
    Objects.requireNonNull(mediaId, "mediaId");
    Objects.requireNonNull(contentType, "contentType");
    Objects.requireNonNull(bytes, "bytes");
  }
}
