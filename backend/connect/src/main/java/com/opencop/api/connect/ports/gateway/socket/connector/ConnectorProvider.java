// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.gateway.socket.connector;

import com.opencop.api.connect.business.connector.ConnectorCreationContext;
import java.util.UUID;

/** Builds the socket connector a connection runs on, once this runtime can run it. */
public interface ConnectorProvider {

  /**
   * Whether this runtime can run the connection with the behavior it requires: always for a
   * connection without an integration, otherwise only when its exact schema version is registered.
   */
  boolean canRun(ConnectorCreationContext context);

  /**
   * Creates the connector of the connection's transport, composed with its integration behavior,
   * which {@link SocketConnector#applyBehavior} keeps in line with the connection.
   */
  SocketConnector create(ConnectorCreationContext context);

  /**
   * Releases what this runtime keeps for a connection across its connectors, its running tasks
   * among them, once it stopped running here: stopped, deleted, taken over elsewhere or found
   * incompatible. Not called when a connector is replaced to restart or recover the connection.
   */
  void release(UUID sourceId);
}
