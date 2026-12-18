// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.dataimport;

import com.opencop.core.sdk.model.provenance.FeatureProvenance;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.geojson.Feature;

/**
 * An import being hidden: the stale revisions that take the objects the hide saw off the live map,
 * to publish with the batch, after which those objects are forgotten.
 *
 * @param provenance the provenance of the instruction's record, which the revisions carry
 */
public record HiddenImport(
    UUID sourceId, UUID importId, FeatureProvenance provenance, List<Feature> revisions) {

  public HiddenImport {
    Objects.requireNonNull(sourceId, "sourceId");
    Objects.requireNonNull(importId, "importId");
    Objects.requireNonNull(provenance, "provenance");
    revisions = List.copyOf(Objects.requireNonNull(revisions, "revisions"));
  }
}
