// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.connection;

import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.model.integration.connection.WriteScope;
import java.util.Optional;
import java.util.UUID;

/**
 * Holds a connection for a write to its facilities, in the writer's transaction and until it ends,
 * and reads what decides whether the write may go ahead. Writes hold the connection together, so
 * they do not wait for each other; deleting the connection or moving it to another integration
 * waits for the writes holding it, and the writes after it read the change.
 */
public interface ConnectionWriteGuard {

  /**
   * @return the connection as held; empty when it does not exist
   * @throws IllegalStateException when the caller runs no transaction to hold the connection in
   */
  Optional<HeldConnection> hold(UUID sourceId);

  /**
   * Holds the connection as {@link #hold(UUID)} does, and the scope as well: writes to the same
   * scope of the connection run one at a time.
   *
   * @return the connection as held; empty when it does not exist
   * @throws IllegalStateException when the caller runs no transaction to hold the connection in
   */
  Optional<HeldConnection> hold(UUID sourceId, WriteScope scope);
}
