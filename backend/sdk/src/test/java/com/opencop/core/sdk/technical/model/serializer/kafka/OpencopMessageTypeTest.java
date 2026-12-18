// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.model.serializer.kafka;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import org.apache.kafka.common.header.internals.RecordHeaders;
import org.junit.jupiter.api.Test;

/**
 * The type header values are on the wire: records already in a topic or a dead-letter topic carry
 * them, so they must not change.
 */
class OpencopMessageTypeTest {

  private static final String OBJECT_GROUP_DELETED = "object-group-deleted";
  private static final String OBJECT_GROUP_REACTIVATED = "object-group-reactivated";
  private static final String OBJECT_GROUP_RENAMED = "object-group-renamed";
  private static final String GROUP_CHANGES_REPORTED = "group-changes-reported";

  @Test
  void eachHostRecordIsNamedByItsStableWireValue() {
    assertThat(OpencopMessageType.OBJECT_GROUP_DELETED.value()).isEqualTo(OBJECT_GROUP_DELETED);
    assertThat(OpencopMessageType.OBJECT_GROUP_REACTIVATED.value())
        .isEqualTo(OBJECT_GROUP_REACTIVATED);
    assertThat(OpencopMessageType.OBJECT_GROUP_RENAMED.value()).isEqualTo(OBJECT_GROUP_RENAMED);
    assertThat(OpencopMessageType.GROUP_CHANGES_REPORTED.value()).isEqualTo(GROUP_CHANGES_REPORTED);
  }

  @Test
  void aRecordWrittenWithAWireValueIsRecognised() {
    assertThat(OpencopMessageType.of(typed(OBJECT_GROUP_DELETED)))
        .contains(OpencopMessageType.OBJECT_GROUP_DELETED);
    assertThat(OpencopMessageType.of(typed(OBJECT_GROUP_REACTIVATED)))
        .contains(OpencopMessageType.OBJECT_GROUP_REACTIVATED);
    assertThat(OpencopMessageType.of(typed(OBJECT_GROUP_RENAMED)))
        .contains(OpencopMessageType.OBJECT_GROUP_RENAMED);
    assertThat(OpencopMessageType.of(typed(GROUP_CHANGES_REPORTED)))
        .contains(OpencopMessageType.GROUP_CHANGES_REPORTED);
  }

  @Test
  void aRecordWithoutAKnownTypeIsNoHostRecord() {
    assertThat(OpencopMessageType.of(new RecordHeaders())).isEmpty();
    assertThat(OpencopMessageType.of(typed("[B"))).isEmpty();
  }

  private static RecordHeaders typed(String value) {
    var headers = new RecordHeaders();
    headers.add(OpencopKafkaHeaders.OPENCOP_TYPE.getName(), value.getBytes(StandardCharsets.UTF_8));
    return headers;
  }
}
