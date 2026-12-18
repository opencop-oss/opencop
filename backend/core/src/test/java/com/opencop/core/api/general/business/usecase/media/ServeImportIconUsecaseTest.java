// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.ports.gateway.authorization.ConnectionAuthorization;
import com.opencop.core.api.general.ports.gateway.media.IconImages;
import com.opencop.core.api.general.ports.usecase.media.CachedIcon;
import com.opencop.core.sdk.model.media.IconOwner;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.gateway.iam.LayerAccessRepository;
import com.opencop.core.sdk.ports.gateway.media.IconOwners;
import com.opencop.core.sdk.technical.gateway.db.iam.LayerRole;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class ServeImportIconUsecaseTest {

  private static final UUID MEDIA_ID = UUID.fromString("00000000-0000-4000-8000-000000000e01");
  private static final UUID USER_ID = UUID.fromString("00000000-0000-4000-8000-000000000e02");
  private static final UUID LAYER_ID = UUID.fromString("00000000-0000-4000-8000-000000000e03");
  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000e04");
  private static final CachedIcon ICON =
      new CachedIcon(new byte[] {1, 2}, "image/png", "icons/pin.png");

  private final IconOwners iconOwners = mock(IconOwners.class);

  private final LayerAccessRepository layerAccess = mock(LayerAccessRepository.class);

  private final ConnectionAuthorization sourceAccess = mock(ConnectionAuthorization.class);
  private final IconImages icons = mock(IconImages.class);
  private final ServeImportIconUsecase usecase =
      new ServeImportIconUsecase(iconOwners, layerAccess, sourceAccess, icons);

  @BeforeEach
  void anIconOnALayerAndASource() {
    when(iconOwners.of(MEDIA_ID))
        .thenReturn(List.of(new IconOwner.Layer(LAYER_ID), new IconOwner.Source(SOURCE_ID)));
    when(icons.get(MEDIA_ID)).thenReturn(ICON);
  }

  @Test
  void aMemberOfALayerHoldingTheIconGetsIt() {
    when(layerAccess.userRoles(USER_ID, Set.of(LAYER_ID)))
        .thenReturn(Map.of(LAYER_ID, LayerRole.MEMBER));

    assertThat(usecase.get(MEDIA_ID, USER_ID, false)).isEqualTo(ICON);
  }

  @Test
  void aUserWhoSeesASourceHoldingTheIconGetsIt() {
    when(layerAccess.userRoles(USER_ID, Set.of(LAYER_ID))).thenReturn(Map.of());
    when(sourceAccess.canReadAny(Set.of(SOURCE_ID), USER_ID, false)).thenReturn(true);

    assertThat(usecase.get(MEDIA_ID, USER_ID, false)).isEqualTo(ICON);
  }

  /** As for a connection the user cannot see: the answer never confirms the icon exists. */
  @Test
  void aUserWhoCanReadNoOwnerIsToldTheIconIsNotFound() {
    when(layerAccess.userRoles(any(), any())).thenReturn(Map.of());
    when(sourceAccess.canReadAny(any(), any(), any(Boolean.class))).thenReturn(false);

    assertNotFound(() -> usecase.get(MEDIA_ID, USER_ID, false));
    verifyNoInteractions(icons);
  }

  /**
   * However many layers and sources hold it, an icon is decided in one read of each: anyone able to
   * import an image could link it to many, and each read once cost a query.
   */
  @Test
  void anIconHeldByManyLayersAndSourcesIsDecidedInOneReadOfEach() {
    var layers = new HashSet<UUID>();
    var sources = new HashSet<UUID>();
    var owners = new ArrayList<IconOwner>();
    for (var index = 0; index < 50; index++) {
      var layer = UUID.randomUUID();
      var source = UUID.randomUUID();
      layers.add(layer);
      sources.add(source);
      owners.add(new IconOwner.Layer(layer));
      owners.add(new IconOwner.Source(source));
    }
    when(iconOwners.of(MEDIA_ID)).thenReturn(owners);
    when(layerAccess.userRoles(USER_ID, layers)).thenReturn(Map.of());
    when(sourceAccess.canReadAny(sources, USER_ID, false)).thenReturn(false);

    assertNotFound(() -> usecase.get(MEDIA_ID, USER_ID, false));

    verify(layerAccess).userRoles(USER_ID, layers);
    verify(sourceAccess).canReadAny(sources, USER_ID, false);
    verifyNoMoreInteractions(layerAccess, sourceAccess);
  }

  @Test
  void aGlobalAdminGetsAnyIcon() {
    assertThat(usecase.get(MEDIA_ID, USER_ID, true)).isEqualTo(ICON);
  }

  /** Only media kept as an imported file's icon has owners: no other is served as one. */
  @Test
  void mediaThatIsNoImportedFilesIconIsNotFoundEvenForAGlobalAdmin() {
    var otherMedia = UUID.fromString("00000000-0000-4000-8000-000000000e05");
    when(iconOwners.of(otherMedia)).thenReturn(List.of());

    assertNotFound(() -> usecase.get(otherMedia, USER_ID, true));
    verifyNoInteractions(icons);
  }

  private static void assertNotFound(Runnable call) {
    assertThatThrownBy(call::run)
        .isInstanceOfSatisfying(
            GlobalOpenCopException.class,
            notFound -> assertThat(notFound.getHttpStatus()).isEqualTo(HttpStatus.NOT_FOUND));
  }
}
