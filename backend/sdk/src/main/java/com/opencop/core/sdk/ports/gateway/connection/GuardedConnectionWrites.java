// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.connection;

import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.model.integration.connection.WriteScope;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;

/**
 * Runs a write to a connection's facilities in a transaction of its own, holding the connection
 * through the host's write guard: the work is given the connection as held, empty once it is gone,
 * and what it writes in the transaction is kept when it returns and undone when it throws. What it
 * changes outside the transaction, such as stored files, is not undone.
 */
public interface GuardedConnectionWrites {

  <T> T holding(UUID sourceId, Function<Optional<HeldConnection>, T> work);

  /** Runs the work holding the scope too, so writes to that scope run one at a time. */
  <T> T holding(UUID sourceId, WriteScope scope, Function<Optional<HeldConnection>, T> work);
}
