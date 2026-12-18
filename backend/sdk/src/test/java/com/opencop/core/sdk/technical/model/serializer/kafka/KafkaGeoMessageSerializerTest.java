// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.model.serializer.kafka;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import org.geojson.Feature;
import org.geojson.Point;
import org.junit.jupiter.api.Test;

class KafkaGeoMessageSerializerTest {

  private static final String TOPIC = "opencop.geo.validated";

  private final KafkaGeoMessageSerializer serializer = new KafkaGeoMessageSerializer();

  @Test
  void aFeatureIsWrittenExactlyAsTheGeoJsonSerializerWritesIt() {
    var feature = new Feature();
    feature.setGeometry(new Point(1.0, 2.0));
    feature.setProperty("name", "x");

    assertThat(serializer.serialize(TOPIC, feature))
        .isEqualTo(new KafkaGeoJsonSerializer().serialize(TOPIC, feature));
  }

  @Test
  void anUnreadableRecordIsWrittenBackAsItsOriginalBytes() {
    var raw = "not json".getBytes(StandardCharsets.UTF_8);

    assertThat(serializer.serialize(TOPIC, raw)).isSameAs(raw);
  }
}
