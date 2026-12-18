// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.policy.event;

import com.opencop.core.sdk.technical.model.opencop.OpenCopProperties;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import java.util.Optional;
import java.util.UUID;
import org.geojson.Feature;
import tools.jackson.core.JacksonException;

/**
 * Whether an object's stored revision may be published again as that object, as a delete or a hide
 * does: only when its payload names the source and object of the row it was read by. A corrupt row
 * must never publish one object's state under another's identity.
 */
public final class StoredRevisionPolicy {

  private StoredRevisionPolicy() {}

  /**
   * The stored revision's properties, read afresh, when they name that source and that object;
   * empty when they name another, name none, or cannot be read. Being a fresh copy, they can be
   * changed without changing the stored revision.
   */
  public static Optional<OpenCopProperties> propertiesOf(
      Feature stored, UUID sourceId, String objectId) {
    OpenCopProperties properties;
    try {
      properties = OpenCopPropertiesParser.readFromFeature(stored);
    } catch (JacksonException | IllegalArgumentException _) {
      return Optional.empty();
    }
    return namesTheObject(properties, sourceId, objectId)
        ? Optional.of(properties)
        : Optional.empty();
  }

  private static boolean namesTheObject(
      OpenCopProperties properties, UUID sourceId, String objectId) {
    return properties != null
        && sourceId.equals(properties.getSource())
        && objectId.equals(properties.getObjectId());
  }
}
