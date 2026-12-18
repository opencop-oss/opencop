// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.usecase.media;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/** Clients read the stored media or URL of a view under the name {@code record}. */
class AttachmentViewJsonTest {

  private static final String WIRE_NAME = "record";

  private final ObjectMapper objectMapper = new ObjectMapper();

  @Test
  void aFileAttachmentAnswersItsMediaAsRecord() {
    var json =
        objectMapper.readTree(
            objectMapper.writeValueAsString(
                new AttachmentView.File(null, "https://media.example.test/file", List.of())));

    assertThat(json.has(WIRE_NAME)).isTrue();
    assertThat(json.has("mediaRecord")).isFalse();
    assertThat(json.get("kind").asString()).isEqualTo("FILE");
  }

  @Test
  void aUrlAttachmentAnswersItsUrlAsRecord() {
    var json = objectMapper.readTree(objectMapper.writeValueAsString(new AttachmentView.Url(null)));

    assertThat(json.has(WIRE_NAME)).isTrue();
    assertThat(json.has("mediaUrlRecord")).isFalse();
    assertThat(json.get("kind").asString()).isEqualTo("URL");
  }

  @Test
  void aMediaViewAnswersItsMediaAsRecord() {
    var json =
        objectMapper.readTree(
            objectMapper.writeValueAsString(
                new MediaView(null, "https://media.example.test/file", List.of())));

    assertThat(json.has(WIRE_NAME)).isTrue();
    assertThat(json.has("mediaRecord")).isFalse();
  }
}
