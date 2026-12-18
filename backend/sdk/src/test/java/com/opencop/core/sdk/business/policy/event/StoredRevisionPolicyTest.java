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

/** A stored revision is published again as its object only when it names that object. */
class StoredRevisionPolicyTest {

  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000b01");
  private static final UUID OTHER_SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000b02");
  private static final UUID STORED_EVENT = UUID.fromString("00000000-0000-4000-8000-000000000b03");
  private static final String OBJECT_ID = "alpha";

  @Test
  void aRevisionNamingItsObjectGivesItsProperties() {
    var properties =
        StoredRevisionPolicy.propertiesOf(stored(SOURCE, OBJECT_ID), SOURCE, OBJECT_ID);

    assertThat(properties)
        .hasValueSatisfying(read -> assertThat(read.getId()).isEqualTo(STORED_EVENT));
  }

  @Test
  void aRevisionNamingAnotherSourceGivesNothing() {
    assertThat(
            StoredRevisionPolicy.propertiesOf(stored(OTHER_SOURCE, OBJECT_ID), SOURCE, OBJECT_ID))
        .isEmpty();
  }

  @Test
  void aRevisionNamingAnotherObjectGivesNothing() {
    assertThat(StoredRevisionPolicy.propertiesOf(stored(SOURCE, "bravo"), SOURCE, OBJECT_ID))
        .isEmpty();
  }

  @Test
  void aRevisionWithoutPropertiesGivesNothing() {
    var bare = new Feature();
    bare.setGeometry(new Point(1, 2));

    assertThat(StoredRevisionPolicy.propertiesOf(bare, SOURCE, OBJECT_ID)).isEmpty();
  }

  @Test
  void aRevisionWhosePropertiesCannotBeReadGivesNothing() {
    var unreadable = new Feature();
    unreadable.setProperty(
        OpenCopPropertiesParser.OPENCOP_NODE,
        Map.of("source", "not-a-uuid", "objectId", OBJECT_ID));

    assertThat(StoredRevisionPolicy.propertiesOf(unreadable, SOURCE, OBJECT_ID)).isEmpty();
  }

  /** The caller sets a new event id on them, which must not reach the stored revision. */
  @Test
  void thePropertiesGivenAreACopy() {
    var stored = stored(SOURCE, OBJECT_ID);

    StoredRevisionPolicy.propertiesOf(stored, SOURCE, OBJECT_ID)
        .orElseThrow()
        .setId(UUID.randomUUID());

    assertThat(OpenCopPropertiesParser.readFromFeature(stored).getId()).isEqualTo(STORED_EVENT);
  }

  private static Feature stored(UUID sourceId, String objectId) {
    var properties = new OpenCopProperties();
    properties.setId(STORED_EVENT);
    properties.setSource(sourceId);
    properties.setObjectId(objectId);
    return OpenCopPropertiesParser.writeToFeature(properties, new Point(1, 2));
  }
}
