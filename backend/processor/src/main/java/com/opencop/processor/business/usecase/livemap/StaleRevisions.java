// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.livemap;

import com.opencop.core.sdk.ports.gateway.geo.LatestFeatureReader;
import com.opencop.processor.business.factory.livemap.HidingRevisionsFactory;
import com.opencop.processor.business.model.livemap.HidingRevisions;
import java.time.Clock;
import java.util.Collection;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.geojson.Feature;

/**
 * Builds the revisions that take a source's objects off the live map: each object's latest revision
 * again, stale from the clock's instant.
 */
public class StaleRevisions {

  private final LatestFeatureReader latestRevisions;
  private final Clock clock;

  public StaleRevisions(LatestFeatureReader latestRevisions, Clock clock) {
    this.latestRevisions = Objects.requireNonNull(latestRevisions, "latestRevisions");
    this.clock = Objects.requireNonNull(clock, "clock");
  }

  /**
   * The revisions taking the objects off the live map, read from their latest stored revisions, as
   * {@link HidingRevisionsFactory#hide} builds them. An object an earlier batch mapped and
   * persisting has not stored yet has nothing to take it off from, so it stays.
   *
   * @param mappedHere the last revision the caller's batch mapped of each object, by object id
   */
  public HidingRevisions hide(
      UUID sourceId, Collection<String> objectIds, Map<String, Feature> mappedHere) {
    return HidingRevisionsFactory.hide(
        sourceId,
        objectIds,
        latestRevisions.findLatest(sourceId, objectIds),
        mappedHere,
        UUID::randomUUID,
        clock.instant());
  }
}
