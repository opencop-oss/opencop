// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.helper.zip;

import com.opencop.core.sdk.technical.gateway.extractor.ZipSiphon;
import com.opencop.core.sdk.technical.mapper.engine.MapperEngineException;
import java.io.IOException;
import java.util.List;
import java.util.Locale;

public final class KmzUtil {

  /**
   * The most entries a KMZ may hold, its bundled icons included. A mapper reads a KMZ in memory,
   * from a layer import or a connection's file import alike, so a KMZ past either limit is refused
   * rather than unzipped.
   */
  public static final int MAX_ENTRIES = 10_000;

  /** The most a KMZ may unzip to, every entry counted. */
  public static final long MAX_INFLATED_BYTES = 50L * 1_024 * 1_024;

  /** The code a mapping error carries for a KMZ past either limit. */
  public static final String TOO_LARGE = "KMZ_TOO_LARGE";

  /** Both limits, as a zip reader takes them. */
  public static final ZipSiphon.ArchiveLimits ARCHIVE_LIMITS =
      new ZipSiphon.ArchiveLimits(MAX_ENTRIES, MAX_INFLATED_BYTES);

  private static final byte ZIP_MAGIC_1 = 0x50; // 'P'
  private static final byte ZIP_MAGIC_2 = 0x4B; // 'K'

  private KmzUtil() {}

  public static boolean isZip(byte[] payload) {
    return payload != null
        && payload.length >= 2
        && payload[0] == ZIP_MAGIC_1
        && payload[1] == ZIP_MAGIC_2;
  }

  public static List<byte[]> unwrapToKmlIfNeeded(byte[] payload) throws MapperEngineException {
    if (!isZip(payload)) {
      return List.of(payload);
    }

    try {
      ZipSiphon.Result result =
          ZipSiphon.siphon(
              payload,
              path -> path.toLowerCase(Locale.ROOT).endsWith(".kml"),
              MAX_ENTRIES,
              MAX_INFLATED_BYTES,
              ARCHIVE_LIMITS);

      List<byte[]> kmlFiles =
          result.extractedByPath().values().stream().map(ZipSiphon.ZipAsset::bytes).toList();

      if (kmlFiles.isEmpty()) {
        throw new MapperEngineException("KMZ_ERROR", "KMZ contains no .kml file", null);
      }

      return kmlFiles;
    } catch (ZipSiphon.ZipLimitExceededException e) {
      throw new MapperEngineException(
          TOO_LARGE,
          "KMZ holds more than "
              + MAX_ENTRIES
              + " entries or unzips past "
              + MAX_INFLATED_BYTES
              + " bytes",
          e);
    } catch (IOException e) {
      throw new MapperEngineException("KMZ_ERROR", "Failed to unzip KMZ payload", e);
    }
  }
}
