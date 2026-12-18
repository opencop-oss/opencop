// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import com.opencop.core.sdk.ports.gateway.socket.ConnectorState;

/** Where a connection's session stands: idle until it connects, then connected, then closed. */
sealed interface SessionPhase
    permits SessionPhase.Idle, SessionPhase.Connected, SessionPhase.Closed {

  /** Not connected yet. */
  record Idle() implements SessionPhase {}

  /** Connected: its message behaviors, actions and task lane run. */
  record Connected() implements SessionPhase {}

  /**
   * Closed for good: nothing of it runs again.
   *
   * @param reported the state it reports, or null until its socket reports it, after an explicit
   *     stop
   */
  record Closed(ConnectorState reported) implements SessionPhase {

    boolean awaitsReport() {
      return reported == null;
    }
  }
}
