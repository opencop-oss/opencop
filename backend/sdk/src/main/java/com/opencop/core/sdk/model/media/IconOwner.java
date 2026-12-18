// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.media;

import java.util.Objects;
import java.util.UUID;

/**
 * What an imported file's icons belong to: the layer it was imported into, or the connection's
 * source it was imported onto. Whoever can read it can read its icons.
 */
public sealed interface IconOwner {

  UUID id();

  record Layer(UUID id) implements IconOwner {

    public Layer {
      Objects.requireNonNull(id, "id");
    }
  }

  record Source(UUID id) implements IconOwner {

    public Source {
      Objects.requireNonNull(id, "id");
    }
  }
}
