// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.media;

import com.opencop.core.sdk.model.media.KeptMediaFile;
import com.opencop.core.sdk.model.media.MediaUsage;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * The media rows of files kept under an id their content names, such as imported icons and the
 * files connections keep for their sources: a file kept already is found by its id, and keeping it
 * again leaves it as it is.
 */
public interface KeptMediaFiles {

  /** The files among these that are kept. */
  Set<UUID> keptAmong(Collection<UUID> mediaIds);

  /**
   * Writes the rows of files the media store already holds, ready, scoped to whoever can read what
   * links them, and of no user. In the caller's transaction, when it runs in one.
   */
  void keep(List<KeptMediaFile> files, MediaUsage usage);
}
