// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan;

/**
 * Follows a connection's session: what runs while the connection is connected starts and stops with
 * it. The session calls {@link #planned} and {@link #connected} under its lock, so neither races a
 * close and neither may block; what waits on the peer is the {@link Announcement} it hands back,
 * which the session runs outside its lock.
 */
interface SessionObserver {

  /** The session's plan from now on: given as the session is created, and on every swap. */
  void planned(ConnectionBehaviorPlan plan);

  /**
   * The session connected, or swapped its plan while connected: what runs on the plan starts.
   *
   * @return what to announce for exactly what started, outside the session's lock; a swap landing
   *     first stops what it announces
   */
  Announcement connected();

  /** The session closed, once and for good: what ran stops. Follows the close, outside its lock. */
  void closed();

  /** What follows a start outside the session's lock. */
  @FunctionalInterface
  interface Announcement {

    Announcement NONE = _ -> {};

    /**
     * @param swapped whether a plan swap, rather than the socket connecting, started it
     */
    void announce(boolean swapped);
  }
}
