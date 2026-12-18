// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.livemap;

import com.opencop.core.sdk.model.provenance.FeatureProvenance;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * The objects of a source one record asked to take off the live map should they be orphaned once
 * its batch is recorded: in no Object Group of the source.
 *
 * @param objectIds in the order asked, each once
 * @param provenance the requesting record's, which the revisions taking them off carry
 * @param sequence where the request stands among what its batch mapped: an object the batch maps
 *     again after it stays on the map
 */
public record HideRequest(
    UUID sourceId, Set<String> objectIds, FeatureProvenance provenance, int sequence) {

  public HideRequest {
    Objects.requireNonNull(sourceId, "sourceId");
    objectIds =
        Collections.unmodifiableSet(
            new LinkedHashSet<>(Objects.requireNonNull(objectIds, "objectIds")));
    Objects.requireNonNull(provenance, "provenance");
  }

  /** The same request for those of its objects only, in its order. */
  public HideRequest only(Collection<String> kept) {
    var narrowed = new LinkedHashSet<String>();
    for (var objectId : objectIds) {
      if (kept.contains(objectId)) {
        narrowed.add(objectId);
      }
    }
    return new HideRequest(sourceId, narrowed, provenance, sequence);
  }
}
