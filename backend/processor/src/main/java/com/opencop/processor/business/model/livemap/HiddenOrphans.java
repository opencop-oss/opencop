// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.livemap;

import com.opencop.core.sdk.model.provenance.FeatureProvenance;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.geojson.Feature;

/**
 * The stale revisions taking off the live map the orphaned objects one record asked to hide, to
 * publish with its batch.
 *
 * @param provenance the requesting record's, which the revisions carry
 */
public record HiddenOrphans(UUID sourceId, FeatureProvenance provenance, List<Feature> revisions) {

  public HiddenOrphans {
    Objects.requireNonNull(sourceId, "sourceId");
    Objects.requireNonNull(provenance, "provenance");
    revisions = List.copyOf(Objects.requireNonNull(revisions, "revisions"));
  }
}
