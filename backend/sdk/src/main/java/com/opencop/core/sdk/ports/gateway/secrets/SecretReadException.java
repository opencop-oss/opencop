// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.secrets;

import jakarta.annotation.Nullable;
import java.io.Serial;
import java.util.OptionalInt;

/** A confirmed read failed. Only the category and optional HTTP status are safe to report. */
public final class SecretReadException extends IllegalStateException {
  @Serial private static final long serialVersionUID = 1L;

  public enum Failure {
    TOKEN_NOT_READY,
    TOKEN_FILE_ERROR,
    ACCESS_DENIED,
    SERVER_ERROR,
    TRANSPORT,
    UNEXPECTED_RESPONSE
  }

  private final Failure failure;
  @Nullable private final Integer httpStatus;

  public SecretReadException(Failure failure) {
    super(failure.name());
    this.failure = failure;
    this.httpStatus = null;
  }

  public SecretReadException(Failure failure, int httpStatus) {
    super("%s (HTTP %d)".formatted(failure, httpStatus));
    this.failure = failure;
    this.httpStatus = httpStatus;
  }

  public Failure failure() {
    return failure;
  }

  public OptionalInt httpStatus() {
    return httpStatus == null ? OptionalInt.empty() : OptionalInt.of(httpStatus);
  }
}
