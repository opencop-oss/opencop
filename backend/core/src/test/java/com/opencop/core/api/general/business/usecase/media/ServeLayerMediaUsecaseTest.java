// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.ports.gateway.media.IconImages;
import com.opencop.core.api.general.ports.gateway.media.LayerMediaRepository;
import com.opencop.core.api.general.ports.usecase.media.CachedIcon;
import com.opencop.core.api.general.ports.usecase.media.MediaNotFoundException;
import com.opencop.core.api.general.ports.usecase.media.MediaView;
import com.opencop.core.api.general.ports.usecase.media.RetrieveMedia;
import com.opencop.core.api.iam.ports.usecase.access.layer.LayerManager;
import com.opencop.core.sdk.business.model.iam.access.Layer;
import com.opencop.core.sdk.business.model.iam.access.LayerMember;
import com.opencop.core.sdk.ports.audit.AuthzAccessDeniedException;
import com.opencop.core.sdk.ports.audit.AuthzReasonCode;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.technical.gateway.db.iam.LayerRole;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

/** A layer's media, served to its members and global admins, and only as the layer holds it. */
class ServeLayerMediaUsecaseTest {

  private static final UUID LAYER = UUID.fromString("00000000-0000-4000-8000-000000000c01");
  private static final UUID MEDIA = UUID.fromString("00000000-0000-4000-8000-000000000c02");
  private static final UUID USER = UUID.fromString("00000000-0000-4000-8000-000000000c03");
  private static final CachedIcon ICON =
      new CachedIcon("png".getBytes(StandardCharsets.UTF_8), "image/png", "icons/pin.png");

  @SuppressWarnings("unchecked")
  private final LayerManager<Layer, LayerMember> layers = mock(LayerManager.class);

  private final LayerMediaRepository layerMedia = mock(LayerMediaRepository.class);
  private final RetrieveMedia media = mock(RetrieveMedia.class);
  private final IconImages icons = mock(IconImages.class);
  private final ServeLayerMediaUsecase usecase =
      new ServeLayerMediaUsecase(layers, layerMedia, media, icons);

  @Test
  void aMemberOfTheLayerGetsTheImageItHolds() {
    when(layers.getMemberRole(LAYER, USER)).thenReturn(Optional.of(LayerRole.MEMBER));
    when(layerMedia.exists(LAYER, MEDIA)).thenReturn(true);
    when(icons.get(MEDIA)).thenReturn(ICON);

    assertThat(usecase.image(LAYER, MEDIA, USER, false)).isEqualTo(ICON);
  }

  @Test
  void aGlobalAdminGetsItWithoutARoleOnTheLayer() {
    when(layerMedia.exists(LAYER, MEDIA)).thenReturn(true);
    when(icons.get(MEDIA)).thenReturn(ICON);

    assertThat(usecase.image(LAYER, MEDIA, USER, true)).isEqualTo(ICON);
  }

  @Test
  void aUserWithNoRoleOnTheLayerIsRefusedBeforeAnythingIsRead() {
    when(layers.getMemberRole(LAYER, USER)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> usecase.image(LAYER, MEDIA, USER, false))
        .isInstanceOfSatisfying(
            AuthzAccessDeniedException.class,
            refused ->
                assertThat(refused.reasonCode())
                    .isEqualTo(AuthzReasonCode.MISSING_SOURCE_OR_LAYER_ROLE));
    verifyNoInteractions(layerMedia, icons);
  }

  /** A member of one layer cannot read another's media by its id. */
  @Test
  void mediaTheLayerDoesNotHoldIsNotFound() {
    when(layers.getMemberRole(LAYER, USER)).thenReturn(Optional.of(LayerRole.OWNER));
    when(layerMedia.exists(LAYER, MEDIA)).thenReturn(false);

    assertThatThrownBy(() -> usecase.describe(LAYER, MEDIA, USER, false))
        .isInstanceOfSatisfying(
            GlobalOpenCopException.class,
            refused -> assertThat(refused.getHttpStatus()).isEqualTo(HttpStatus.NOT_FOUND));
    verifyNoInteractions(media, icons);
  }

  @Test
  void aMemberGetsWhatTheMediaIs() throws MediaNotFoundException {
    var view = mock(MediaView.class);
    when(layers.getMemberRole(LAYER, USER)).thenReturn(Optional.of(LayerRole.EDITOR));
    when(layerMedia.exists(LAYER, MEDIA)).thenReturn(true);
    when(media.getWithoutAccessCheck(MEDIA)).thenReturn(view);

    assertThat(usecase.describe(LAYER, MEDIA, USER, false)).isSameAs(view);
  }

  @Test
  void mediaLinkedToTheLayerButGoneIsNotFound() throws MediaNotFoundException {
    when(layers.getMemberRole(LAYER, USER)).thenReturn(Optional.of(LayerRole.ADMIN));
    when(layerMedia.exists(LAYER, MEDIA)).thenReturn(true);
    when(media.getWithoutAccessCheck(MEDIA)).thenThrow(new MediaNotFoundException(MEDIA));

    assertThatThrownBy(() -> usecase.describe(LAYER, MEDIA, USER, false))
        .isInstanceOfSatisfying(
            GlobalOpenCopException.class,
            refused -> assertThat(refused.getHttpStatus()).isEqualTo(HttpStatus.NOT_FOUND));
  }
}
