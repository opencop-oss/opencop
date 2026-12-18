// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.endpoint.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.ports.usecase.media.CachedIcon;
import com.opencop.core.api.general.ports.usecase.media.ServeImportIcon;
import com.opencop.core.sdk.technical.security.OpenCopPrincipal;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;

class IconEndpointTest {

  private static final UUID MEDIA_ID = UUID.fromString("00000000-0000-4000-8000-000000000f01");
  private static final UUID USER_ID = UUID.fromString("00000000-0000-4000-8000-000000000f02");

  private final ServeImportIcon serveImportIcon = mock(ServeImportIcon.class);
  private final IconEndpoint endpoint = new IconEndpoint(serveImportIcon);

  /** The image itself, which a browser keeps a while for the user only and renders in place. */
  @Test
  void answersTheIconsImageForTheUserAsking() {
    givenTheIcon(new CachedIcon(new byte[] {1, 2}, "image/png", "files/pin.png"));

    var response = endpoint.getIcon(principal(), MEDIA_ID);

    assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
    assertThat(response.getHeaders().getContentType()).isEqualTo(MediaType.IMAGE_PNG);
    assertThat(response.getHeaders().getCacheControl()).contains("private");
    assertThat(response.getHeaders().getContentDisposition().isAttachment()).isFalse();
    assertThat(response.getBody()).containsExactly(1, 2);
  }

  /** An SVG can carry script, so opening its URL downloads it rather than running it as Core. */
  @Test
  void offersAnSvgIconAsADownloadUnderItsName() {
    givenTheIcon(new CachedIcon(new byte[] {3}, "image/svg+xml", "files/pin.svg"));

    var response = endpoint.getIcon(principal(), MEDIA_ID);

    var disposition = response.getHeaders().getContentDisposition();
    assertThat(disposition.isAttachment()).isTrue();
    assertThat(disposition.getFilename()).isEqualTo("pin.svg");
    assertThat(response.getHeaders().getContentType()).hasToString("image/svg+xml");
    assertThat(response.getBody()).containsExactly(3);
  }

  /** An icon kept without a name still downloads, under a name of its own. */
  @Test
  void offersAnSvgIconWithoutANameAsADownload() {
    givenTheIcon(new CachedIcon(new byte[] {3}, "image/svg+xml", null));

    var response = endpoint.getIcon(principal(), MEDIA_ID);

    var disposition = response.getHeaders().getContentDisposition();
    assertThat(disposition.isAttachment()).isTrue();
    assertThat(disposition.getFilename()).isEqualTo("download");
  }

  private void givenTheIcon(CachedIcon icon) {
    when(serveImportIcon.get(MEDIA_ID, USER_ID, false)).thenReturn(icon);
  }

  private static OpenCopPrincipal principal() {
    var principal = mock(OpenCopPrincipal.class);
    when(principal.internalUserId()).thenReturn(USER_ID);
    when(principal.isGlobalAdmin()).thenReturn(false);
    return principal;
  }
}
