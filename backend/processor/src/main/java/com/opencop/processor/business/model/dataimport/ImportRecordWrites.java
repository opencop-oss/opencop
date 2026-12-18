// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.dataimport;

import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * What a batch writes to the import record before it is published. The imports it forgets lose
 * every object stored for them first; the objects it records are then added, so an import forgotten
 * and producing again in one batch keeps what it produced after the forget.
 *
 * @param forgotten the imports whose stored objects are forgotten
 * @param recorded the objects recorded for each import
 */
public record ImportRecordWrites(Set<ImportKey> forgotten, Map<ImportKey, Set<String>> recorded) {

  public ImportRecordWrites {
    forgotten = Set.copyOf(Objects.requireNonNull(forgotten, "forgotten"));
    recorded = Map.copyOf(Objects.requireNonNull(recorded, "recorded"));
  }
}
