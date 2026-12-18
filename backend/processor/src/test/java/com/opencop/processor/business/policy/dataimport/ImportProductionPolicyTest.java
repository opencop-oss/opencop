// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.policy.dataimport;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.technical.model.opencop.OpenCopProperties;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import com.opencop.processor.business.policy.event.StorableObjectIdPolicy;
import java.util.List;
import java.util.UUID;
import org.geojson.Feature;
import org.geojson.LngLatAlt;
import org.geojson.Point;
import org.junit.jupiter.api.Test;

class ImportProductionPolicyTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
  private static final UUID OTHER_SOURCE_ID =
      UUID.fromString("00000000-0000-4000-8000-0000000000a2");

  /** Each object once, with the last revision the record mapped of it. */
  @Test
  void anImportProducesTheObjectsOfItsOwnSourceItMappedEachOnce() {
    var alphaAgain = feature(SOURCE_ID, "alpha");

    var produced =
        ImportProductionPolicy.revisionsProduced(
            SOURCE_ID,
            List.of(feature(SOURCE_ID, "alpha"), feature(SOURCE_ID, "bravo"), alphaAgain));

    assertThat(produced.keySet()).containsExactly("alpha", "bravo");
    assertThat(produced.get("alpha")).isSameAs(alphaAgain);
  }

  /** A mapper may name another source, or no object, on what it maps: no import of this one. */
  @Test
  void anObjectOfAnotherSourceOrWithoutAnIdIsNotTheImports() {
    var produced =
        ImportProductionPolicy.revisionsProduced(
            SOURCE_ID,
            List.of(feature(OTHER_SOURCE_ID, "alpha"), feature(SOURCE_ID, " "), new Feature()));

    assertThat(produced.keySet()).isEmpty();
  }

  /** Recorded, an id no table can hold would fail every record of the batch it is written with. */
  @Test
  void anObjectWhoseIdNoTableCanHoldIsNotTheImports() {
    var longest = "x".repeat(StorableObjectIdPolicy.MAX_LENGTH);

    var produced =
        ImportProductionPolicy.revisionsProduced(
            SOURCE_ID,
            List.of(
                feature(SOURCE_ID, longest + "x"),
                feature(SOURCE_ID, "event\u00001"),
                feature(SOURCE_ID, longest)));

    assertThat(produced.keySet()).containsExactly(longest);
  }

  private static Feature feature(UUID sourceId, String objectId) {
    return OpenCopPropertiesParser.writeToFeature(
        new OpenCopProperties.Builder().objectId(objectId).source(sourceId).build(),
        new Point(new LngLatAlt(2.35, 48.85)));
  }
}
