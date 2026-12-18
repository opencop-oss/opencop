// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.ports.gateway;

import java.net.URI;
import java.util.Optional;

/** Reads the {@code Content-Type} response header of a URL without consuming its body. */
public interface ContentTypeProbe {

  /**
   * The header value, or empty when the host is unreachable, refused, answered non-2xx, or sent
   * none.
   */
  Optional<String> contentType(URI uri);
}
