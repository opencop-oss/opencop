// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.mapper;

import java.util.UUID;

/**
 * The mappers bundled with the host, which every deployment has under these ids: installed from
 * {@code profiles/mappers}, or declared by the host's built-in integration. A connection stores a
 * mapper's id, so these are contract values that never change.
 */
public final class BundledMappers {

  /** Reads KML and KMZ files: {@code profiles/mappers/kml+kmz.v1.json}. */
  public static final UUID KML_KMZ = UUID.fromString("f6c26161-4cdc-4122-b781-4a2cad937cfe");

  /**
   * Reads a GeoJSON FeatureCollection file into the source or layer it is imported onto, naming and
   * styling each feature from its properties: declared by the built-in integration.
   */
  public static final UUID GEOJSON_FILE = UUID.fromString("3c9e7a52-1d84-4f6b-a0e5-7b2f9c4d8e61");

  private BundledMappers() {}
}
