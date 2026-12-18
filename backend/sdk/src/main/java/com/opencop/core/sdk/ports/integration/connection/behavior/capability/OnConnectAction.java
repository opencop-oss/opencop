// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.behavior.capability;

import com.opencop.core.sdk.ports.integration.connection.behavior.ConnectionBehaviorContribution;
import com.opencop.core.sdk.ports.integration.connection.behavior.action.OnConnectActionContext;
import java.time.Duration;
import java.util.Optional;
import java.util.Set;

/**
 * Acts upstream, rather than writing to the socket, each time the connection connects, and again
 * whenever its settings, or the records its integration's extensions keep on it, change while it
 * stays connected.
 *
 * <p>Actions run one at a time in registry order, apart from the socket: they never hold the
 * connection's read loop or delay its on-connect messages. A new trigger interrupts the action in
 * progress, since what it was started on is no longer current, then runs the actions again with the
 * new context once it has stopped, or a short grace has passed. An action stops promptly when
 * interrupted, rather than going on to act on what it was started with: its context stops working
 * as it is interrupted. Each attempt is limited by the action's own {@link #timeLimit} or, when it
 * declares none, the host's action timeout, after which it is interrupted the same way. A failure
 * or a timeout is logged and the action runs again on the next trigger; it never closes the
 * connection. An action therefore makes the upstream system match what its context describes,
 * whatever earlier attempts left behind.
 */
public interface OnConnectAction<S> extends ConnectionBehaviorContribution<S> {

  /** Brings the upstream system in line with the connection, its settings and records. */
  @SuppressWarnings("java:S112") // Integrations reach upstream systems with their own clients.
  void act(OnConnectActionContext<S> context) throws Exception;

  /**
   * How long one attempt may run, when the action needs other than the host's action timeout. The
   * host caps it at its own maximum, with a warning when it starts, so a declared limit is a
   * request, never a guarantee.
   */
  default Optional<Duration> timeLimit() {
    return Optional.empty();
  }

  /**
   * The extensions of this integration whose records the action works from, lowercase kebab-case.
   * The host follows only the records actions declare: a change to them runs the action again, and
   * its context lends them as they were when the attempt started. An extension keeping many records
   * no action declares costs the connection nothing, and a change to them runs no action; an action
   * can still read them, as they are when it reads.
   */
  default Set<String> recordsRead() {
    return Set.of();
  }
}
