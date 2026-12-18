// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.policy.event;

import java.util.Optional;

/**
 * Whether a feature's objectId can be stored. The history, and every other table that keys rows by
 * object, holds an objectId of at most 255 characters, and PostgreSQL stores no NUL character in
 * text. Saved, a feature whose objectId breaks either would fail the whole batch it is saved with,
 * so it is turned away first. A blank objectId is left to the save, which turns that record away
 * alone.
 */
public final class StorableObjectIdPolicy {

  /** The most characters, as PostgreSQL counts them, of an objectId the tables hold. */
  public static final int MAX_LENGTH = 255;

  private static final char NUL = '\0';

  private StorableObjectIdPolicy() {}

  /** Why the objectId cannot be stored, or empty when it can or there is none. */
  public static Optional<String> violation(String objectId) {
    if (objectId == null) {
      return Optional.empty();
    }
    if (isTooLong(objectId)) {
      return Optional.of("is longer than " + MAX_LENGTH + " characters");
    }
    if (objectId.indexOf(NUL) >= 0) {
      return Optional.of("holds a NUL character");
    }
    return Optional.empty();
  }

  /**
   * PostgreSQL counts characters, not the UTF-16 units Java does, so an objectId of characters
   * outside the Basic Multilingual Plane is counted again before it is turned away.
   */
  private static boolean isTooLong(String objectId) {
    return objectId.length() > MAX_LENGTH
        && objectId.codePointCount(0, objectId.length()) > MAX_LENGTH;
  }
}
