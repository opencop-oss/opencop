// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.endpoint.layer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.ports.usecase.media.CachedIcon;
import com.opencop.core.api.general.ports.usecase.media.ServeLayerMedia;
import com.opencop.core.sdk.technical.security.OpenCopPrincipal;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

class LayerMediaEndpointTest {

  private static final UUID LAYER_ID = UUID.fromString("00000000-0000-4000-8000-000000000e01");
  private static final UUID MEDIA_ID = UUID.fromString("00000000-0000-4000-8000-000000000e02");
  private static final UUID USER_ID = UUID.fromString("00000000-0000-4000-8000-000000000e03");
  private static final String ANY_IMAGE = "image/*";

  private final ServeLayerMedia serveLayerMedia = mock(ServeLayerMedia.class);
  private final LayerMediaEndpoint endpoint = new LayerMediaEndpoint(serveLayerMedia);

  @Test
  void answersALayersImageToRenderInPlace() {
    givenTheImage(new CachedIcon(new byte[] {1}, "image/png", "files/pin.png"));

    var response = endpoint.getMedia(principal(), LAYER_ID, MEDIA_ID, ANY_IMAGE);

    assertThat(response.getHeaders().getContentType()).isEqualTo(MediaType.IMAGE_PNG);
    assertThat(response.getHeaders().getContentDisposition().isAttachment()).isFalse();
    assertThat(response.getBody()).isEqualTo(new byte[] {1});
  }

  /** An SVG can carry script, so opening its URL downloads it rather than running it as Core. */
  @Test
  void offersALayersSvgImageAsADownload() {
    givenTheImage(new CachedIcon(new byte[] {2}, "image/svg+xml", "files/pin.svg"));

    var response = endpoint.getMedia(principal(), LAYER_ID, MEDIA_ID, ANY_IMAGE);

    var disposition = response.getHeaders().getContentDisposition();
    assertThat(disposition.isAttachment()).isTrue();
    assertThat(disposition.getFilename()).isEqualTo("pin.svg");
  }

  private void givenTheImage(CachedIcon icon) {
    when(serveLayerMedia.image(LAYER_ID, MEDIA_ID, USER_ID, false)).thenReturn(icon);
  }

  private static OpenCopPrincipal principal() {
    var principal = mock(OpenCopPrincipal.class);
    when(principal.internalUserId()).thenReturn(USER_ID);
    when(principal.isGlobalAdmin()).thenReturn(false);
    return principal;
  }
}
