// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.model;

import java.util.Objects;

/**
 * This Connect instance, as the connections it runs and the tasks it claims name it. Its id is
 * resolved once per process, so every part of the instance names it alike.
 */
public record ConnectInstance(String id) {

  public ConnectInstance {
    Objects.requireNonNull(id, "id");
  }
}
