// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.endpoint.layer;

import com.opencop.core.api.general.ports.usecase.media.ServeLayerMedia;
import com.opencop.core.api.general.technical.endpoint.media.IconResponses;
import com.opencop.core.sdk.technical.security.OpenCopPrincipal;
import java.util.Locale;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Serves a layer's media, through {@link ServeLayerMedia}, in two response modes:
 *
 * <ul>
 *   <li>{@code Accept: application/json} — returns JSON {@code MediaView} with SAS URL
 *   <li>Any other Accept — returns raw image bytes with correct Content-Type (Caffeine-cached), as
 *       {@link IconResponses} answers an icon
 * </ul>
 */
@RestController
@RequestMapping("/v1/layers")
public class LayerMediaEndpoint {

  private final ServeLayerMedia serveLayerMedia;

  LayerMediaEndpoint(ServeLayerMedia serveLayerMedia) {
    this.serveLayerMedia = serveLayerMedia;
  }

  @GetMapping("/{layerId}/media/{mediaId}")
  public ResponseEntity<Object> getMedia(
      @AuthenticationPrincipal OpenCopPrincipal authentication,
      @PathVariable UUID layerId,
      @PathVariable UUID mediaId,
      @RequestHeader(value = "Accept", defaultValue = "") String accept) {
    var userId = authentication.internalUserId();
    var isGlobalAdmin = authentication.isGlobalAdmin();
    if (wantsJson(accept)) {
      return ResponseEntity.ok(
          (Object) serveLayerMedia.describe(layerId, mediaId, userId, isGlobalAdmin));
    }
    var icon = serveLayerMedia.image(layerId, mediaId, userId, isGlobalAdmin);
    return IconResponses.ok(icon).body((Object) icon.bytes());
  }

  private static boolean wantsJson(String accept) {
    var normalized = accept.toLowerCase(Locale.ROOT);
    return normalized.contains("application/json");
  }
}
