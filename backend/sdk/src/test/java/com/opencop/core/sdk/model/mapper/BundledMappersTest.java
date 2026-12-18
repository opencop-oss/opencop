// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.mapper;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class BundledMappersTest {

  /** The id a deployment installs the bundled mapper under, read from the mapper itself. */
  @Test
  void theKmlMapperIsNamedByTheIdItIsInstalledUnder() throws IOException {
    try (var resource =
        getClass().getClassLoader().getResourceAsStream("profiles/mappers/kml+kmz.v1.json")) {
      var id = new ObjectMapper().readTree(resource).get("id").asString();

      assertThat(UUID.fromString(id)).isEqualTo(BundledMappers.KML_KMZ);
    }
  }
}
