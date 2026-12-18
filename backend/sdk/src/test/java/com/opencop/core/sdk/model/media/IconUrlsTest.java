// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class IconUrlsTest {

  private static final UUID MEDIA_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");

  @Test
  void anIconOfKnownSizeIsServedWithItsSizeAsAFragment() {
    assertThat(IconUrls.of(icon(64, 48)))
        .isEqualTo("opencop:url:/v1/icons/11111111-1111-1111-1111-111111111111#64x48");
  }

  @Test
  void anIconOfUnknownSizeIsServedWithTheDefaultSize() {
    assertThat(IconUrls.of(icon(null, null))).endsWith(MEDIA_ID + "#64x64");
  }

  @Test
  void anHrefAsCoreWritesOneIsServed() {
    assertThat(IconUrls.isServed(IconUrls.of(icon(64, 48)))).isTrue();
    assertThat(IconUrls.isServed("opencop:url:/v1/icons/" + MEDIA_ID)).isTrue();
  }

  /** Anything more, or other, could make a browser fetch another path from Core. */
  @ParameterizedTest
  @ValueSource(
      strings = {
        "opencop:url:/v1/icons/../admin/users",
        "opencop:url:/v1/icons/11111111-1111-1111-1111-111111111111/../../admin",
        "opencop:url:/v1/icons/11111111-1111-1111-1111-111111111111?x=1",
        "opencop:url:/v1/icons/abc-123#64x64",
        "opencop:url:/v1/admin/users",
        "https://example.com/v1/icons/11111111-1111-1111-1111-111111111111"
      })
  void anyOtherHrefIsNot(String href) {
    assertThat(IconUrls.isServed(href)).isFalse();
  }

  private static BundledIcon icon(Integer widthPx, Integer heightPx) {
    return new BundledIcon(
        "icons/marker.png", MEDIA_ID, "image/png", new byte[] {1}, widthPx, heightPx);
  }
}
