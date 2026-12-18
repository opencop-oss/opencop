// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.endpoint.media;

import com.opencop.core.api.general.ports.usecase.media.ServeImportIcon;
import com.opencop.core.sdk.model.media.IconUrls;
import com.opencop.core.sdk.technical.security.OpenCopPrincipal;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * Serves an imported file's icon by its id alone, whatever layer or source holds it: its URL names
 * no owner, so linking it to another layer or source leaves the URL as it is.
 */
@RestController
public class IconEndpoint {

  private final ServeImportIcon serveImportIcon;

  IconEndpoint(ServeImportIcon serveImportIcon) {
    this.serveImportIcon = serveImportIcon;
  }

  @GetMapping(IconUrls.PATH + "{mediaId}")
  public ResponseEntity<byte[]> getIcon(
      @AuthenticationPrincipal OpenCopPrincipal authentication, @PathVariable UUID mediaId) {
    var icon =
        serveImportIcon.get(
            mediaId, authentication.internalUserId(), authentication.isGlobalAdmin());
    return IconResponses.ok(icon).body(icon.bytes());
  }
}
