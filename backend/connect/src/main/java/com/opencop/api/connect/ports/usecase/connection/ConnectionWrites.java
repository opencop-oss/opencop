// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.usecase.connection;

import java.io.IOException;
import java.util.UUID;

/** Writes on the connections this instance runs, through the connector running each now. */
public interface ConnectionWrites {

  /**
   * Writes the payload on the connection's socket, to its upstream. These are its integration's
   * protocol messages, which the access mode does not govern: it governs map features only.
   *
   * @throws IllegalStateException when the connection does not run here or is not connected;
   *     nothing is written
   * @throws IOException when the write fails
   */
  void send(UUID sourceId, byte[] payload) throws IOException;

  /**
   * Restarts the connection, as when its upstream stopped answering: its socket is closed at once,
   * ending what it was writing, and opened anew. A connection that does not run here is left alone.
   */
  void restart(UUID sourceId, Throwable reason);
}
