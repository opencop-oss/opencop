// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.livemap;

import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.geojson.Feature;

/**
 * Of the objects a source's records asked to hide, those that may leave the live map: in no Object
 * Group of the source and produced by no import of it, as their records' batch left them.
 *
 * @param objectIds the orphaned objects
 * @param stored the latest stored revision of each orphaned object that has one, by object id
 */
public record OrphanedObjects(Set<String> objectIds, Map<String, Feature> stored) {

  public OrphanedObjects {
    objectIds =
        Collections.unmodifiableSet(
            new LinkedHashSet<>(Objects.requireNonNull(objectIds, "objectIds")));
    stored = Map.copyOf(Objects.requireNonNull(stored, "stored"));
  }
}
