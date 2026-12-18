// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.mapper;

import com.opencop.core.sdk.model.media.BundledIcons;
import java.util.UUID;

/**
 * Context supplied to mapper execution.
 *
 * <p>{@code sourceId} identifies the namespace that will own mapped features, not necessarily a
 * data-source row. Real-time ingestion supplies a data-source ID, layer import supplies the target
 * layer ID, and mapper preview may supply {@code null}. Callers must establish the ingestion
 * context before resolving or enriching this value as a particular resource kind.
 *
 * @param bundledIcons the images the mapped file bundles, which its features name by their hrefs
 */
public record MappingProperties(
    UUID sourceId, UUID importId, boolean preview, BundledIcons bundledIcons) {

  public MappingProperties(UUID sourceId, UUID importId, boolean preview) {
    this(sourceId, importId, preview, BundledIcons.NONE);
  }
}
