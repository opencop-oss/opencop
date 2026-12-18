// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.policy.event;

import com.opencop.core.sdk.technical.model.opencop.OpenCopProperties;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.geojson.Feature;

/** Decides which of a source's objects a record mapped, and their state as it left them. */
public final class MappedObjectsPolicy {

  private MappedObjectsPolicy() {}

  /**
   * The objects of its own source a record mapped, with an id, each once, with the last revision
   * the record mapped of it. A mapper may name another source on what it maps, which is not this
   * source's object. An object whose id no table can hold is left out; validation turns that object
   * away too, so it never lands.
   *
   * @return each object's revision by its id, in the order first mapped; empty when it mapped none
   */
  public static Map<String, Feature> lastRevisions(UUID sourceId, List<Feature> features) {
    var revisions = new LinkedHashMap<String, Feature>();
    for (var feature : features) {
      var properties = OpenCopPropertiesParser.readFromFeature(feature);
      if (isOfTheSource(properties, sourceId)) {
        revisions.put(properties.getObjectId(), feature);
      }
    }
    return revisions;
  }

  private static boolean isOfTheSource(OpenCopProperties properties, UUID sourceId) {
    return properties != null
        && sourceId.equals(properties.getSource())
        && properties.getObjectId() != null
        && !properties.getObjectId().isBlank()
        && StorableObjectIdPolicy.violation(properties.getObjectId()).isEmpty();
  }
}
