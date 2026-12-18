// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.livemap;

import java.util.List;
import org.geojson.Feature;

/**
 * The revisions taking a source's objects off the live map, and the objects none was built for.
 *
 * @param revisions the revisions taking the objects off, each already stale
 * @param withoutRevision the objects that had no stored revision, nor one mapped in the caller's
 *     batch, to build one from, in the order asked
 * @param unreadable the objects whose revision names another object or cannot be read, in the order
 *     asked
 */
public record HidingRevisions(
    List<Feature> revisions, List<String> withoutRevision, List<String> unreadable) {

  public HidingRevisions {
    revisions = List.copyOf(revisions);
    withoutRevision = List.copyOf(withoutRevision);
    unreadable = List.copyOf(unreadable);
  }
}
