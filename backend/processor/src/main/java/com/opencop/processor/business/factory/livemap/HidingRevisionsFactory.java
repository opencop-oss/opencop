// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.factory.livemap;

import com.opencop.core.sdk.business.policy.event.StoredRevisionPolicy;
import com.opencop.core.sdk.technical.model.opencop.StaleRevisionFactory;
import com.opencop.processor.business.model.livemap.HidingRevisions;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import org.geojson.Feature;

/**
 * Builds the revisions that take a source's objects off the live map, from revisions its caller
 * already holds: each object's latest revision again, stale from the given instant.
 */
public final class HidingRevisionsFactory {

  private HidingRevisionsFactory() {}

  /**
   * The revisions taking the objects off the live map: each from its latest stored revision or,
   * with none stored yet, from the one the caller's batch mapped of it. An object with neither has
   * nothing to take off, so it stays.
   *
   * <p>A revision is built only from one naming the object: its properties are read afresh, so the
   * revision it was built from is left as it is, and a corrupt row never publishes one object's
   * state under another's identity.
   *
   * @param stored the latest stored revision of each object that has one, by object id
   * @param mappedHere the last revision the caller's batch mapped of each object, by object id
   * @param eventIds gives each revision built its event id
   * @param at when the revisions go stale
   */
  public static HidingRevisions hide(
      UUID sourceId,
      Collection<String> objectIds,
      Map<String, Feature> stored,
      Map<String, Feature> mappedHere,
      Supplier<UUID> eventIds,
      Instant at) {
    var revisions = new ArrayList<Feature>();
    var unreadable = new ArrayList<String>();
    var withoutRevision = new ArrayList<String>();
    for (var objectId : objectIds) {
      var latest = stored.containsKey(objectId) ? stored.get(objectId) : mappedHere.get(objectId);
      if (latest == null) {
        withoutRevision.add(objectId);
        continue;
      }
      var properties = StoredRevisionPolicy.propertiesOf(latest, sourceId, objectId);
      if (properties.isEmpty()) {
        unreadable.add(objectId);
        continue;
      }
      revisions.add(
          StaleRevisionFactory.staleRevision(
              properties.get(), latest.getGeometry(), eventIds.get(), at));
    }
    return new HidingRevisions(revisions, withoutRevision, unreadable);
  }
}
