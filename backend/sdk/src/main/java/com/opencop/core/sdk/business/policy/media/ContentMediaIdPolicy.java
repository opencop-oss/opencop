// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.policy.media;

import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.UUID;

/**
 * Identifies media named by its content, so keeping the same content again names the same media.
 * Each kind seeds its ids with a word of its own, which keeps the kinds apart: a file a source
 * keeps and an imported icon of the same bytes are two media. Changing a seed keeps every media of
 * its kind again, and breaks the links already stored to it.
 */
public final class ContentMediaIdPolicy {

  /** Seed of a file a connection keeps as media of its source. */
  private static final String SOURCE_FILE_SEED = "attachment:";

  /** Seed of an icon an imported archive bundles. */
  private static final String ICON_SEED = "icon:";

  private ContentMediaIdPolicy() {}

  /**
   * The id a source keeps the file of that SHA-256 under: one per source and content, whoever
   * reports it, so a source can only ever name its own.
   */
  public static UUID sourceFileId(UUID sourceId, String sha256) {
    Objects.requireNonNull(sourceId, "sourceId");
    Objects.requireNonNull(sha256, "sha256");
    return idOf(SOURCE_FILE_SEED + sourceId + ":" + sha256);
  }

  /**
   * The id an imported icon of that image's SHA-256 is kept under: one per image, whoever imported
   * it, each layer or source holding it linking it.
   */
  public static UUID iconId(String imageSha256) {
    Objects.requireNonNull(imageSha256, "imageSha256");
    return idOf(ICON_SEED + imageSha256);
  }

  private static UUID idOf(String seeded) {
    return UUID.nameUUIDFromBytes(seeded.getBytes(StandardCharsets.UTF_8));
  }
}
