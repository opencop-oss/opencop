// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.dataimport;

import java.util.Objects;
import java.util.UUID;

/**
 * One of the files a connection's integration keeps on it, imported onto the connection's source.
 *
 * @param file the kept file
 * @param mapperId the mapper that reads it, which maps it whatever its source
 */
public record FileImport(UUID file, UUID mapperId) {

  public FileImport {
    Objects.requireNonNull(file, "file");
    Objects.requireNonNull(mapperId, "mapperId");
  }
}
