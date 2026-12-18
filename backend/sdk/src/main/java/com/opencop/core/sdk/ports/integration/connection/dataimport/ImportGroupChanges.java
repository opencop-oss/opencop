// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.dataimport;

import java.util.UUID;

/**
 * How a capability changes its connection's Object Group memberships by import: every object an
 * import of the connection's source produced joins or leaves a group, without the capability
 * knowing their ids. The host applies each change to the objects it recorded for the import when it
 * reaches the change, in order with what the connection published before it: an import's contents
 * published first are all among them. Nothing is kept for later, so an object the import produces
 * afterwards joins nothing until a later change. An import the host has no record of changes
 * nothing. Each returns once the broker acknowledged the change, and throws when it did not or the
 * wait was interrupted, which keeps the thread's interrupt.
 */
public interface ImportGroupChanges {

  /**
   * Every object the import produced joins the group, as a Group Change's join does.
   *
   * @throws IllegalArgumentException when the host cannot record the group key; nothing is reported
   * @throws IllegalStateException once the call the facility was lent for is over
   */
  void join(UUID importId, String groupKey);

  /**
   * Every object the import produced leaves the group, and stays on the map.
   *
   * @throws IllegalArgumentException when the host cannot record the group key; nothing is reported
   * @throws IllegalStateException once the call the facility was lent for is over
   */
  void leave(UUID importId, String groupKey);
}
