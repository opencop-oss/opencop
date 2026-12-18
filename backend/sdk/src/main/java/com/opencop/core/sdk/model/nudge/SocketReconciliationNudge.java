// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.nudge;

/**
 * Wakes the Connect instances to reconcile their connections with the desired state now, rather
 * than on their next poll. A nudge for a change to one extension's records names the extension, so
 * an instance can skip a reconcile no on-connect action's reads would change; any other nudge names
 * none.
 *
 * @param extensionId the extension whose records changed, or null for any other change
 */
public record SocketReconciliationNudge(int version, String extensionId) implements Nudge {
  public static final int CURRENT_VERSION = 1;
  public static final String CHANNEL = "opencop_connect_reconciliation_nudges";

  /** A change to a connection's desired state other than its records. */
  public static SocketReconciliationNudge current() {
    return new SocketReconciliationNudge(CURRENT_VERSION, null);
  }

  /** A change to the records the extension keeps on a connection. */
  public static SocketReconciliationNudge recordsChanged(String extensionId) {
    return new SocketReconciliationNudge(CURRENT_VERSION, extensionId);
  }

  @Override
  public String channel() {
    return CHANNEL;
  }
}
