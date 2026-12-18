// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection;

import java.io.IOException;

/** How a capability writes on its connection's socket, to its upstream. */
@FunctionalInterface
public interface ConnectionChannel {

  /**
   * Writes the payload on the connection's socket, as the connection's own messages are written,
   * whole and never interleaved with them.
   *
   * @throws IllegalStateException when the connection is not connected, or once the call the
   *     facility was lent for is over
   * @throws UnsupportedOperationException when the connection's transport only receives, as a UDP
   *     listener does
   * @throws IOException when the write fails, or the call was interrupted
   */
  void send(byte[] payload) throws IOException;
}
