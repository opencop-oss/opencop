// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class BundledIconsTest {

  private static final BundledIcon MARKER =
      new BundledIcon("files/marker.png", UUID.randomUUID(), "image/png", new byte[] {1}, 16, 16);

  @Test
  void anIconIsFoundAtItsPathInTheArchive() {
    var bundled = new BundledIcons(new byte[] {0}, List.of(MARKER), List.of("doc.kml"));

    assertThat(bundled.at("files/marker.png")).contains(MARKER);
    assertThat(bundled.at("marker.png")).isEmpty();
  }
}
