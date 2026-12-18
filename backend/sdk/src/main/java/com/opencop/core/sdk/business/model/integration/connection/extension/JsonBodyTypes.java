// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection.extension;

import java.util.Map;
import java.util.Objects;

/** The type a JSON body binds to: a body's value is always an object, never a primitive. */
final class JsonBodyTypes {

  private static final Map<Class<?>, Class<?>> WRAPPERS =
      Map.of(
          boolean.class, Boolean.class,
          byte.class, Byte.class,
          char.class, Character.class,
          short.class, Short.class,
          int.class, Integer.class,
          long.class, Long.class,
          float.class, Float.class,
          double.class, Double.class);

  private JsonBodyTypes() {}

  /**
   * The type itself, or its wrapper for a primitive.
   *
   * @throws IllegalArgumentException for {@code void.class}: a body without content is none()
   */
  @SuppressWarnings("unchecked")
  static <T> Class<T> of(Class<T> type) {
    Objects.requireNonNull(type, "type");
    if (type == void.class) {
      throw new IllegalArgumentException("A body without content is declared as none()");
    }
    return (Class<T>) WRAPPERS.getOrDefault(type, type);
  }
}
