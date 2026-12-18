// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.model.opencop;

import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;
import org.geojson.Feature;
import org.geojson.GeoJsonObject;

/**
 * Builds the revision that takes an object off the live map: its latest revision again, already
 * stale. That is how OpenCOP deletes an object; nothing is erased.
 */
public final class StaleRevisionFactory {

  private StaleRevisionFactory() {}

  /**
   * The object's latest revision as a new event at that instant, stale from it on: same object,
   * properties and geometry, under a new event id.
   *
   * <p>The revision is timed at the instant rather than at the latest revision's own time, so it
   * outranks every update of the object that came before it, including one not stored yet when the
   * latest revision was read.
   *
   * @param latest the latest revision's properties, read afresh: the new event id and times are set
   *     on them
   * @param geometry the latest revision's geometry
   * @param eventId the new revision's event id
   */
  public static Feature staleRevision(
      OpenCopProperties latest, GeoJsonObject geometry, UUID eventId, Instant at) {
    Objects.requireNonNull(eventId, "eventId");
    var millis = at.toEpochMilli();
    latest.setId(eventId);
    latest.setTimestampz(new Timestampz(millis, millis, millis));
    return OpenCopPropertiesParser.writeToFeature(latest, geometry);
  }
}
