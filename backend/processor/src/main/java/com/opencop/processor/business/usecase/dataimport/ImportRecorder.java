// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.dataimport;

import com.opencop.core.sdk.ports.gateway.geo.LatestFeatureReader;
import com.opencop.processor.business.usecase.livemap.StaleRevisions;
import com.opencop.processor.ports.gateway.dataimport.ImportRecordStore;
import java.time.Clock;
import java.util.Objects;

/**
 * Records which objects each import of a source produced, as its records are mapped, and acts on an
 * import by its id: hiding takes what it produced off the live map, forgetting leaves it, and a
 * change by import moves what it produced in or out of a group. Each raw batch does so through its
 * own {@link ImportBatch}, in the batch's order, so an instruction sees every object its import
 * produced before it, however far persisting the objects lags behind.
 */
public class ImportRecorder {

  private final ImportRecordStore store;
  private final StaleRevisions staleRevisions;

  public ImportRecorder(ImportRecordStore store, LatestFeatureReader latestRevisions, Clock clock) {
    this.store = Objects.requireNonNull(store, "store");
    this.staleRevisions = new StaleRevisions(latestRevisions, clock);
  }

  /** What one raw batch does to its sources' imports, fed in the batch's order. */
  public ImportBatch newBatch() {
    return new ImportBatch(store, staleRevisions);
  }
}
