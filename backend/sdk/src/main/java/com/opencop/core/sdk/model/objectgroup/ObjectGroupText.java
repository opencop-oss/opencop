// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

import java.util.Optional;

/**
 * What an Object Group's key and name may be, wherever they come from: an integration through the
 * host's Object Group port, or a mapper's Group Changes. Nothing is trimmed: a key is an upstream
 * identifier, taken as it is.
 */
public final class ObjectGroupText {

  /** The longest key, object id or name the host stores, in UTF-16 units. */
  public static final int MAX_LENGTH = 255;

  /** The one character the host's text columns cannot store. */
  private static final char NUL = '\0';

  private ObjectGroupText() {}

  /**
   * Why a group key, or an object id a Group Change names, cannot be stored, or empty when it can:
   * it is present, not blank, at most {@value #MAX_LENGTH} units long and holds no NUL.
   */
  public static Optional<String> keyViolation(String key) {
    if (key == null) {
      return Optional.of("must not be null");
    }
    if (key.isBlank()) {
      return Optional.of("must not be blank");
    }
    if (key.length() > MAX_LENGTH) {
      return Optional.of("must be at most " + MAX_LENGTH + " characters");
    }
    if (key.indexOf(NUL) >= 0) {
      return Optional.of("must not contain NUL characters");
    }
    return Optional.empty();
  }

  /**
   * Refuses a group key, or an object id a Group Change names, that cannot be stored.
   *
   * @param name what the value is, to name it in the refusal
   * @throws IllegalArgumentException naming why, as {@link #keyViolation} says it
   */
  public static void requireKey(String key, String name) {
    keyViolation(key)
        .ifPresent(
            violation -> {
              throw new IllegalArgumentException(name + " " + violation);
            });
  }

  /**
   * Why a group name cannot be stored, or empty when it can: as a key, and with no control
   * character either, since a name is shown to people.
   */
  public static Optional<String> nameViolation(String name) {
    var asKey = keyViolation(name);
    if (asKey.isPresent()) {
      return asKey;
    }
    if (hasControlCharacter(name)) {
      return Optional.of("must not contain control characters");
    }
    return Optional.empty();
  }

  private static boolean hasControlCharacter(String text) {
    return text.chars().anyMatch(Character::isISOControl);
  }
}
