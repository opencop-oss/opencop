// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import java.util.regex.Pattern;

/**
 * The service a coordinator decides leadership for, for example {@code core}, {@code processor} or
 * {@code websocket}; configured per service as {@code opencop.leadership.role}.
 *
 * <p>Spring Boot binds the scalar property through this record's single-{@code String} canonical
 * constructor, so an invalid role fails binding with the message below.
 */
public record LeadershipRole(String name) {

  private static final Pattern NAME = Pattern.compile("[a-z]([a-z0-9-]{0,38}[a-z0-9])?");

  public LeadershipRole {
    if (name == null || !NAME.matcher(name).matches()) {
      throw new IllegalArgumentException(
          "opencop.leadership.role must be 1-40 lowercase letters, digits or inner hyphens, got '"
              + name
              + "'");
    }
  }

  /** Kubernetes Lease name used unless opencop.leadership.kubernetes.lease-name is set. */
  public String defaultLeaseName() {
    return "opencop-" + name + "-leader";
  }
}
