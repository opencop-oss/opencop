// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.gateway.socket.connector;

import com.opencop.api.connect.business.connector.ConnectorCreationContext;
import com.opencop.api.connect.business.connector.ConnectorListener;
import com.opencop.core.sdk.ports.gateway.socket.ConnectorState;
import java.io.IOException;
import java.util.UUID;

public interface SocketConnector extends AutoCloseable {

  UUID id();

  ConnectorState state();

  void start();

  boolean stop();

  /**
   * Writes the bytes to the upstream, whole.
   *
   * @throws IllegalStateException when the connector is not running
   * @throws UnsupportedOperationException when its transport only receives
   * @throws IOException when the write fails, or the writing thread was interrupted
   */
  default void send(byte[] data) throws IOException {
    throw new UnsupportedOperationException();
  }

  /**
   * Brings the connector's integration behavior in line with the connection, keeping its socket
   * open: its plan follows the effective integration settings, and its on-connect actions the
   * records the integration's extensions keep on the connection. A connector without integration
   * behavior has none to change.
   *
   * @return whether its behavior changed: its plan was swapped, which happens only when its
   *     effective settings changed, or its actions took changed extension records
   */
  default boolean applyBehavior(ConnectorCreationContext context) {
    return false;
  }

  void addListener(ConnectorListener listener);

  void removeListener(ConnectorListener listener);

  @Override
  default void close() {
    stop();
  }
}
