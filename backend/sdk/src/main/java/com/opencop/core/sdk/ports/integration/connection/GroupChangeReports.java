// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection;

import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import java.util.List;

/**
 * How a capability, or an extension operation managing the connection, reports changes to its
 * connection's Object Group memberships, as the connection's ingress mapper reports them.
 */
@FunctionalInterface
public interface GroupChangeReports {

  /**
   * Reports the changes: the host records them for the connection. A capability's are recorded in
   * order with the payloads the connection publishes before and after, which travel with them. An
   * extension operation's are recorded before what the operation then does to the connection's
   * groups, and after what the broker already holds of the connection, but not always after a
   * payload the connection had yet to publish. Nothing the connection receives can make such a
   * report, so it is how a capability states what only it found out, such as a group's whole
   * membership read from its upstream. It returns once the broker acknowledged them.
   *
   * @throws IllegalArgumentException when the changes are too large to travel together; nothing is
   *     reported
   * @throws IllegalStateException once the attempt the facility was lent for is over, for a
   *     capability lent it for one attempt, such as an on-connect action or a connection task
   * @throws RuntimeException when the broker did not acknowledge them, or the wait was interrupted,
   *     which keeps the thread's interrupt
   */
  void report(List<GroupChange> changes);
}
