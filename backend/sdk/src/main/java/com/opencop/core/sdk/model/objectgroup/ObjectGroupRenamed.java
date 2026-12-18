// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

import java.util.Objects;

/**
 * Core renamed one of a source's Object Groups. Core publishes it only when the name changed, on
 * the raw topic under the source's key, so the processor tells the source's browsers of the new
 * name in order with the source's own messages. The source travels in the record's {@code
 * opencop-source-id} header, as for every raw record.
 */
public record ObjectGroupRenamed(String groupKey) {

  public ObjectGroupRenamed {
    Objects.requireNonNull(groupKey, "groupKey");
  }
}
