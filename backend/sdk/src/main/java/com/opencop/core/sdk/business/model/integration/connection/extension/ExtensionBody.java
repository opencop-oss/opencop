// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection.extension;

/**
 * The body an extension operation takes with its request: none, or a JSON value. The host reads it;
 * the handler only sees the value. What an operation answers with is its {@link ExtensionResponse}.
 *
 * @param <T> the type of the body's value
 */
public sealed interface ExtensionBody<T> {

  /** No body. */
  static ExtensionBody<Void> none() {
    return None.INSTANCE;
  }

  /**
   * A JSON body read into a value of the type. A primitive type stands for its wrapper, since a
   * body's value is always an object.
   *
   * @throws IllegalArgumentException for {@code void.class}: an operation without a body declares
   *     {@link #none()}
   */
  static <T> ExtensionBody<T> json(Class<T> type) {
    return new Json<>(type);
  }

  /** No body. */
  enum None implements ExtensionBody<Void> {
    INSTANCE
  }

  /** A JSON body bound to its value's type. */
  record Json<T>(Class<T> type) implements ExtensionBody<T> {

    public Json {
      type = JsonBodyTypes.of(type);
    }
  }
}
