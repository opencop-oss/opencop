// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.policy.event;

import com.opencop.core.sdk.technical.model.opencop.OpenCopProperties;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import java.util.UUID;
import org.geojson.Feature;
import tools.jackson.core.JacksonException;

/**
 * Which updates must stay in order: every update about one tracked object, identified by its source
 * and object id.
 *
 * <p>Publishing an object's updates under its {@code source:objectId} key puts them on one
 * partition of each topic, so they are consumed in the order they were received. A null key means
 * the feature has no stable identity and so nothing to keep in order; the broker spreads it.
 */
public final class EventPartitionKeyPolicy {

  private EventPartitionKeyPolicy() {}

  /**
   * Key for a feature as a mapper produced it.
   *
   * <p>Most decoders attach the parsed properties object, which is used without conversion; GeoJSON
   * passthrough attaches the producer's raw map, which pays a conversion here. Key derivation must
   * be total: a malformed node gives no key, so the record is published unkeyed and still fails at
   * the validation stage that owns feature rejection.
   */
  public static String keyFor(Feature feature) {
    Object node = feature.getProperty(OpenCopPropertiesParser.OPENCOP_NODE);
    if (node instanceof OpenCopProperties properties) {
      return keyFor(properties);
    }
    try {
      return keyFor(OpenCopPropertiesParser.readFromFeature(feature));
    } catch (JacksonException | IllegalArgumentException _) {
      return null;
    }
  }

  public static String keyFor(OpenCopProperties properties) {
    if (properties == null
        || properties.getSource() == null
        || properties.getObjectId() == null
        || properties.getObjectId().isBlank()) {
      return null;
    }
    return keyFor(properties.getSource(), properties.getObjectId());
  }

  public static String keyFor(UUID source, String objectId) {
    return source + ":" + objectId;
  }
}
