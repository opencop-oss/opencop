// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.task;

import java.util.Objects;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;

/**
 * Task payloads as the task table keeps them: a payload record's fields as a JSON object, written
 * and read with the host's codec. A stored payload is read ignoring the fields its record no longer
 * declares, so a payload record may gain fields while older tasks wait.
 */
public final class ConnectionTaskPayloads {

  private final ObjectMapper mapper;

  public ConnectionTaskPayloads(ObjectMapper mapper) {
    this.mapper = Objects.requireNonNull(mapper, "mapper");
  }

  public String encode(Record payload) {
    return mapper.writeValueAsString(payload);
  }

  /**
   * @throws UnreadableTaskPayloadException when the stored payload cannot be read as the record
   */
  public <P extends Record> P decode(String encoded, Class<P> payloadType) {
    try {
      return mapper
          .readerFor(payloadType)
          .without(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
          .readValue(encoded);
    } catch (JacksonException unreadable) {
      throw new UnreadableTaskPayloadException(payloadType, unreadable);
    }
  }
}
