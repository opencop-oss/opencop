// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import java.util.Objects;
import java.util.UUID;

/**
 * A write to a connection's facilities the host refused, because the connection was deleted or
 * moved to another integration than the writer's. Nothing of the write was kept.
 */
public final class ConnectionRefusedException extends IllegalStateException {

  private final ConnectionRefusal reason;

  public ConnectionRefusedException(UUID sourceId, ConnectionRefusal reason) {
    super(message(sourceId, Objects.requireNonNull(reason, "reason")));
    this.reason = reason;
  }

  public ConnectionRefusal reason() {
    return reason;
  }

  private static String message(UUID sourceId, ConnectionRefusal reason) {
    return switch (reason) {
      case DELETED -> "Connection " + sourceId + " was deleted";
      case REBOUND -> "Connection " + sourceId + " was moved to another integration";
    };
  }
}
