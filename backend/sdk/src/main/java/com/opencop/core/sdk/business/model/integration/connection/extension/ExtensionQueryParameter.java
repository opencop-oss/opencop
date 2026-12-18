// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection.extension;

import java.util.List;
import java.util.Objects;

/**
 * A query parameter an extension operation reads, as the API document publishes it. The host passes
 * every query parameter through to the handler, which still checks what it reads: the declaration
 * only tells callers what to send.
 *
 * @param name the parameter's name
 * @param required whether the operation refuses a request without it
 * @param values the only values the operation accepts; empty when it accepts any
 */
public record ExtensionQueryParameter(String name, boolean required, List<String> values) {

  public ExtensionQueryParameter {
    Objects.requireNonNull(name, "name");
    if (name.isBlank()) {
      throw new IllegalArgumentException("A query parameter has a name");
    }
    values = List.copyOf(Objects.requireNonNull(values, "values"));
  }

  /** A parameter the operation refuses a request without, taking one of those values. */
  public static ExtensionQueryParameter required(String name, String... values) {
    return new ExtensionQueryParameter(name, true, List.of(values));
  }

  /** A parameter the operation reads when given, taking any value. */
  public static ExtensionQueryParameter optional(String name) {
    return new ExtensionQueryParameter(name, false, List.of());
  }
}
