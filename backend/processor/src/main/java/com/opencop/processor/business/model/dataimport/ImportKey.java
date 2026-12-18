// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.dataimport;

import java.util.Objects;
import java.util.UUID;

/** One of a source's imports. */
public record ImportKey(UUID sourceId, UUID importId) {

  public ImportKey {
    Objects.requireNonNull(sourceId, "sourceId");
    Objects.requireNonNull(importId, "importId");
  }
}
