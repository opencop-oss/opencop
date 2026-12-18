// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.model.serializer.kafka;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Optional;
import org.apache.kafka.common.header.Headers;

/**
 * The {@code opencop-type} header that marks the host's own records on the raw topic, which
 * otherwise carries only what connections read. Only the host sets it: nothing a connection
 * receives can. The values are stable names rather than Java class names: records already in a
 * topic or a dead-letter topic must still be recognised when a class moves.
 */
public enum OpencopMessageType {
  /** Core deleted one of the source's Object Groups. */
  OBJECT_GROUP_DELETED("object-group-deleted"),
  /** Core created one of the source's Object Groups, again or anew: sent with every create. */
  OBJECT_GROUP_REACTIVATED("object-group-reactivated"),
  /** The source's on-connect action reported Group Changes, which Connect publishes. */
  GROUP_CHANGES_REPORTED("group-changes-reported"),
  /** An instruction about one of the source's imports, by its id. */
  IMPORT_INSTRUCTION("import-instruction"),
  /** Files the source keeps, which a capability attached to its objects. */
  ATTACHMENTS_REPORTED("attachments-reported"),
  /** Core renamed one of the source's Object Groups. */
  OBJECT_GROUP_RENAMED("object-group-renamed");

  private final String value;

  OpencopMessageType(String value) {
    this.value = value;
  }

  /** The header value naming this type. */
  public String value() {
    return value;
  }

  /** The type a record's header names, if it names one. */
  public static Optional<OpencopMessageType> of(Headers headers) {
    var header = headers.lastHeader(OpencopKafkaHeaders.OPENCOP_TYPE.getName());
    if (header == null) {
      return Optional.empty();
    }
    var named = new String(header.value(), StandardCharsets.UTF_8);
    return Arrays.stream(values()).filter(type -> type.value.equals(named)).findFirst();
  }
}
