// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection.extension;

import java.util.Objects;

/**
 * What an extension operation answers with, and the HTTP status the host answers it with. The host
 * writes the handler's value; the handler only returns it.
 *
 * @param <T> the type of the value the handler returns
 */
public sealed interface ExtensionResponse<T> {

  /** The status the host answers with. */
  int status();

  /** Whether the handler's value is one this response can carry. */
  boolean accepts(Object value);

  /** No body: the operation ran, answered with 204. */
  static ExtensionResponse<Void> none() {
    return None.INSTANCE;
  }

  /**
   * A JSON body written from a value of the type, answered with 200. A primitive type stands for
   * its wrapper.
   *
   * @throws IllegalArgumentException for {@code void.class}: an operation without a body declares
   *     {@link #none()}
   */
  static <T> ExtensionResponse<T> json(Class<T> type) {
    return new Json<>(type, Json.OK);
  }

  /**
   * A JSON body answered with 202: the operation started work that finishes later, and the value
   * tells the caller what to look for.
   */
  static <T> ExtensionResponse<T> accepted(Class<T> type) {
    return new Json<>(type, Json.ACCEPTED);
  }

  /**
   * Bytes of that media type streamed to the caller as a download, answered with 200: the host
   * copies them as it reads them, so a large file never sits whole in memory.
   *
   * @param mediaType what the bytes are, such as {@code application/zip}: the host answers, and
   *     documents, them as that
   */
  static ExtensionResponse<BinaryContent> binary(String mediaType) {
    return new Binary(mediaType);
  }

  /** No body. */
  enum None implements ExtensionResponse<Void> {
    INSTANCE;

    @Override
    public int status() {
      return 204;
    }

    @Override
    public boolean accepts(Object value) {
      return true;
    }
  }

  /**
   * A JSON body bound to its value's type, answered with 200, or with 202 when the operation
   * started work that finishes later.
   */
  record Json<T>(Class<T> type, int status) implements ExtensionResponse<T> {

    /** Answers the operation's result. */
    static final int OK = 200;

    /** Answers that the operation started work which finishes later. */
    static final int ACCEPTED = 202;

    public Json {
      type = JsonBodyTypes.of(type);
      if (status != OK && status != ACCEPTED) {
        throw new IllegalArgumentException(
            "A JSON body answers %d, or %d for work that finishes later, not %d"
                .formatted(OK, ACCEPTED, status));
      }
    }

    @Override
    public boolean accepts(Object value) {
      return type.isInstance(value);
    }
  }

  /** Bytes of that media type streamed to the caller. */
  record Binary(String mediaType) implements ExtensionResponse<BinaryContent> {

    public Binary {
      Objects.requireNonNull(mediaType, "mediaType");
      if (mediaType.isBlank()) {
        throw new IllegalArgumentException("A download names its media type");
      }
    }

    @Override
    public int status() {
      return 200;
    }

    @Override
    public boolean accepts(Object value) {
      return value instanceof BinaryContent;
    }
  }
}
