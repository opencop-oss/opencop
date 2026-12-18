// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.policy.dataimport;

import com.opencop.processor.business.policy.event.MappedObjectsPolicy;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.geojson.Feature;

/** Decides which objects a record mapped under one of a source's imports produced. */
public final class ImportProductionPolicy {

  private ImportProductionPolicy() {}

  /**
   * What a record mapped under one of the source's imports produced: the objects of its own source
   * it mapped, as {@link MappedObjectsPolicy#lastRevisions} reads them, since a mapper may name
   * another source on what it maps, which no import of this one produced. An object whose id no
   * table can hold is left out rather than failing the batch that records the rest.
   *
   * @return each object's revision by its id, in the order first mapped; empty when it produced
   *     none
   */
  public static Map<String, Feature> revisionsProduced(UUID sourceId, List<Feature> features) {
    return MappedObjectsPolicy.lastRevisions(sourceId, features);
  }
}
