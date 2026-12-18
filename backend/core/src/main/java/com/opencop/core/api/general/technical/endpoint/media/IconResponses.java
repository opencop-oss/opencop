// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.endpoint.media;

import com.opencop.core.api.general.ports.usecase.media.CachedIcon;
import com.opencop.core.sdk.model.media.MediaDelivery;
import com.opencop.core.sdk.technical.http.AttachmentDisposition;
import java.util.concurrent.TimeUnit;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/** How Core answers with an icon's image, whichever endpoint serves it. */
public final class IconResponses {

  /** An icon is kept as it was imported, so a browser may keep it a while. */
  private static final long CACHE_HOURS = 1;

  private IconResponses() {}

  /**
   * The answer for the icon, for its image to be the body: of the icon's type, kept for the user
   * only. An image a browser must not render in place, such as an SVG, which can carry script, is
   * offered as a download, as a user's attachment of that type is.
   */
  public static ResponseEntity.BodyBuilder ok(CachedIcon icon) {
    var response =
        ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(icon.mimeType()))
            .cacheControl(CacheControl.maxAge(CACHE_HOURS, TimeUnit.HOURS).cachePrivate());
    if (MediaDelivery.isDownloadedImage(icon.mimeType())) {
      response.header(HttpHeaders.CONTENT_DISPOSITION, AttachmentDisposition.of(icon.filename()));
    }
    return response;
  }
}
