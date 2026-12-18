// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.geo;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import org.geojson.Feature;

/** Reads the latest stored revision of a source's objects. */
public interface LatestFeatureReader {

  /** The latest stored revision of each of the objects that has one, by object id. */
  Map<String, Feature> findLatest(UUID sourceId, Collection<String> objectIds);
}
