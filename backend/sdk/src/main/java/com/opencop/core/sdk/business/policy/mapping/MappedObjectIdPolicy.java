// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.policy.mapping;

import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.UUID;

/**
 * The object a mapped feature is when its mapper names none: one derived from the record it was
 * mapped from and its place among what that record mapped to. Mapping the same record again maps
 * the same features in the same order, so it names the same objects, replacing them rather than
 * adding new ones; another record names others.
 */
public final class MappedObjectIdPolicy {

  private MappedObjectIdPolicy() {}

  /**
   * @param recordId the record the feature was mapped from
   * @param position the feature's place among the features that record mapped to, from 0
   */
  public static String objectIdOf(UUID recordId, int position) {
    Objects.requireNonNull(recordId, "recordId");
    return nameOf(recordId + ":" + position).toString();
  }

  /**
   * The record an imported file is mapped as: the same each time its import maps that file, however
   * often the import is published, so its features are the same objects each time.
   *
   * @param file the file as the import names it
   */
  public static UUID importedFileRecordIdOf(UUID importId, String file) {
    Objects.requireNonNull(importId, "importId");
    Objects.requireNonNull(file, "file");
    return nameOf(importId + ":" + file);
  }

  private static UUID nameOf(String seed) {
    return UUID.nameUUIDFromBytes(seed.getBytes(StandardCharsets.UTF_8));
  }
}
