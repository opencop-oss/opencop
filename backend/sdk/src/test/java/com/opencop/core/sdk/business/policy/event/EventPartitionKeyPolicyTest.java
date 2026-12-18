// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.policy.event;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.technical.model.opencop.OpenCopProperties;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import java.util.Map;
import java.util.UUID;
import org.geojson.Feature;
import org.geojson.Point;
import org.junit.jupiter.api.Test;

class EventPartitionKeyPolicyTest {

  private static final UUID SOURCE = UUID.fromString("6f2c1d4e-8a1b-4c3d-9e5f-0a1b2c3d4e5f");
  private static final String OBJECT_ID = "OBJECT-1";

  @Test
  void keysAnObjectBySourceAndObjectId() {
    assertThat(EventPartitionKeyPolicy.keyFor(SOURCE, OBJECT_ID))
        .isEqualTo(SOURCE + ":" + OBJECT_ID);
  }

  @Test
  void propertiesKeyMatchesTheSourceAndObjectIdKey() {
    var properties = new OpenCopProperties();
    properties.setSource(SOURCE);
    properties.setObjectId(OBJECT_ID);

    assertThat(EventPartitionKeyPolicy.keyFor(properties))
        .isEqualTo(EventPartitionKeyPolicy.keyFor(SOURCE, OBJECT_ID));
  }

  @Test
  void anObjectWithoutStableIdentityHasNoKey() {
    var properties = new OpenCopProperties();
    properties.setSource(SOURCE);
    properties.setObjectId(" ");

    assertThat(EventPartitionKeyPolicy.keyFor(properties)).isNull();
    assertThat(EventPartitionKeyPolicy.keyFor((OpenCopProperties) null)).isNull();
  }

  @Test
  void featureKeyIsItsObjectsKey() {
    var properties = new OpenCopProperties();
    properties.setSource(SOURCE);
    properties.setObjectId(OBJECT_ID);

    var feature = OpenCopPropertiesParser.writeToFeature(properties, new Point(-100.0, 40.0));

    assertThat(EventPartitionKeyPolicy.keyFor(feature))
        .isEqualTo(EventPartitionKeyPolicy.keyFor(SOURCE, OBJECT_ID));
  }

  @Test
  void featureKeyReadsPropertiesCarriedAsAMap() {
    var feature = new Feature();
    feature.setProperty(
        OpenCopPropertiesParser.OPENCOP_NODE,
        Map.of("source", SOURCE.toString(), "objectId", OBJECT_ID));

    assertThat(EventPartitionKeyPolicy.keyFor(feature))
        .isEqualTo(EventPartitionKeyPolicy.keyFor(SOURCE, OBJECT_ID));
  }

  @Test
  void featureWithUnreadablePropertiesHasNoKey() {
    var feature = new Feature();
    feature.setProperty(OpenCopPropertiesParser.OPENCOP_NODE, "not-an-object");

    assertThat(EventPartitionKeyPolicy.keyFor(feature)).isNull();
  }
}
