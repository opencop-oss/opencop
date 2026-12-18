// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.model.serializer.kafka;

import java.nio.charset.StandardCharsets;
import org.apache.kafka.common.serialization.Serializer;
import tools.jackson.databind.ObjectMapper;

/**
 * Writes a pipeline message as JSON: a geo feature on the pipeline topics, or one of Core's records
 * about a source on the raw topic. A byte array, such as a raw record, passes through as it is.
 */
public class KafkaGeoMessageSerializer implements Serializer<Object> {

  private final ObjectMapper mapper = new ObjectMapper();

  @Override
  public byte[] serialize(String topic, Object message) {
    // A record that could not be read reaches the dead-letter topic as its original bytes.
    if (message instanceof byte[] raw) {
      return raw;
    }
    return mapper.writeValueAsString(message).getBytes(StandardCharsets.UTF_8);
  }
}
