// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.model.opencop;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import java.time.Instant;
import java.util.UUID;
import org.geojson.Feature;
import org.geojson.Point;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class StaleRevisionFactoryTest {

  private static final ObjectMapper MAPPER = new ObjectMapper();
  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000a01");
  private static final String OBJECT_ID = "object-alpha";
  private static final Point POSITION = new Point(9, 10);
  private static final UUID LATEST_EVENT = UUID.fromString("00000000-0000-4000-8000-000000000a02");
  private static final UUID HIDING_EVENT = UUID.fromString("00000000-0000-4000-8000-000000000a03");
  private static final Instant AT = Instant.parse("2026-11-11T12:00:00Z");
  private static final long EARLIER = Instant.parse("2026-11-11T09:00:00Z").toEpochMilli();
  private static final long LATER = Instant.parse("2026-11-12T09:00:00Z").toEpochMilli();

  @Test
  void theStaleRevisionIsAnEventOfItsOwnAtTheInstant() {
    var revision = staleRevisionOf(stored(timed()));

    var properties = OpenCopPropertiesParser.readFromFeature(revision);
    assertThat(properties.getId()).isEqualTo(HIDING_EVENT);
    assertThat(properties.getTimestampz().getTime()).isEqualTo(AT.toEpochMilli());
    assertThat(properties.getTimestampz().getStart()).isEqualTo(AT.toEpochMilli());
    assertThat(properties.getTimestampz().getStale()).isEqualTo(AT.toEpochMilli());
  }

  @Test
  void theStaleRevisionKeepsTheObjectAndWhereItIs() {
    var revision = staleRevisionOf(stored(timed()));

    var properties = OpenCopPropertiesParser.readFromFeature(revision);
    assertThat(properties.getSource()).isEqualTo(SOURCE);
    assertThat(properties.getObjectId()).isEqualTo(OBJECT_ID);
    assertThat(properties.getDisplayName()).isEqualTo("Alpha");
    assertThat(properties.getAttributes()).containsEntry("team", "blue");
    assertThat(revision.getGeometry()).isEqualTo(POSITION);
  }

  @Test
  void aRevisionWithoutTimesGetsThem() {
    var revision = staleRevisionOf(stored(""));

    var timestampz = OpenCopPropertiesParser.readFromFeature(revision).getTimestampz();
    assertThat(timestampz.getStale()).isEqualTo(AT.toEpochMilli());
  }

  private static Feature staleRevisionOf(Feature latest) {
    return StaleRevisionFactory.staleRevision(
        OpenCopPropertiesParser.readFromFeature(latest), latest.getGeometry(), HIDING_EVENT, AT);
  }

  /** As the row mapper reads a revision back from {@code geo.features}. */
  private static Feature stored(String timestampz) {
    return MAPPER.readValue(
        """
        {"type":"Feature","geometry":{"type":"Point","coordinates":[9,10]},
         "properties":{"opencop":{"id":"%s","source":"%s","objectId":"%s",
         "displayName":"Alpha","attributes":{"team":"blue"}%s}}}
        """
            .formatted(LATEST_EVENT, SOURCE, OBJECT_ID, timestampz),
        Feature.class);
  }

  private static String timed() {
    return ",\"timestampz\":{\"time\":%d,\"start\":%d,\"stale\":%d}"
        .formatted(EARLIER, EARLIER, LATER);
  }
}
