// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.media;

import java.util.HexFormat;
import java.util.Objects;

/**
 * A file the connection's source keeps, to attach to one of its objects.
 *
 * @param objectId the object the file belongs to
 * @param sha256 the SHA-256 the file was kept under, in lowercase hexadecimal
 */
public record MediaAttachment(String objectId, String sha256) {

  private static final int SHA256_HEX_LENGTH = 64;

  public MediaAttachment {
    Objects.requireNonNull(objectId, "objectId");
    if (objectId.isBlank()) {
      throw new IllegalArgumentException("objectId is blank");
    }
    requireSha256(sha256);
  }

  static void requireSha256(String sha256) {
    Objects.requireNonNull(sha256, "sha256");
    if (sha256.length() != SHA256_HEX_LENGTH
        || !sha256.chars().allMatch(c -> HexFormat.isHexDigit(c) && !Character.isUpperCase(c))) {
      throw new IllegalArgumentException("sha256 is not a lowercase hexadecimal SHA-256");
    }
  }
}
