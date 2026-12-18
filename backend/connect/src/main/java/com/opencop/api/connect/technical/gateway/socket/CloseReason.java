// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import com.opencop.core.sdk.ports.gateway.socket.ConnectorState;
import java.net.SocketTimeoutException;

/**
 * Why a connection's session closed, which says what the close reports and whether it ends the
 * socket.
 */
sealed interface CloseReason {

  /** The host stopped the session; it ends the socket itself, which reports how it closed. */
  record Stopped() implements CloseReason {}

  /** The socket ended on its own, reporting this state. */
  record Ended(ConnectorState state) implements CloseReason {}

  /** A message behavior failed fatally: the socket is closed and the session fails. */
  record Failed(String behavior, Error error) implements CloseReason {}

  /**
   * No data arrived within the receive-idle window: the socket is closed and a restart asked for.
   */
  record IdleTimeout(SocketTimeoutException cause) implements CloseReason {}

  /** The state the close reports at once, or null for one its socket reports. */
  default ConnectorState reports() {
    return switch (this) {
      case Stopped _ -> null;
      case Ended(var state) -> state;
      case Failed _ -> ConnectorState.FAILED;
      case IdleTimeout _ -> ConnectorState.DISCONNECTED;
    };
  }
}
