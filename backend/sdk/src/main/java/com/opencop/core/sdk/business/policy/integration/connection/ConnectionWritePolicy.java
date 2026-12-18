// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.policy.integration.connection;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import java.util.Optional;
import java.util.UUID;

/**
 * Decides whether a write to a connection's facilities may go ahead: only while the connection is
 * live and bound to the writer's integration. Any schema version of that integration will do, since
 * a newer one still offers the integration's facilities.
 */
public final class ConnectionWritePolicy {

  private ConnectionWritePolicy() {}

  /**
   * @param held the connection as the write guard read it; empty once it is gone
   * @param writerIntegrationId the integration the writer acts for
   */
  public static ConnectionWriteAccess access(
      Optional<HeldConnection> held, UUID writerIntegrationId) {
    var live = liveness(held);
    if (live instanceof ConnectionWriteAccess.Refused) {
      return live;
    }
    if (!writerIntegrationId.equals(held.orElseThrow().integrationId())) {
      return new ConnectionWriteAccess.Refused(ConnectionRefusal.REBOUND);
    }
    return ConnectionWriteAccess.GRANTED;
  }

  /**
   * Whether a write no integration is known for may go ahead, such as the host's own records of the
   * connection: only while the connection is live, whatever integration it is bound to.
   *
   * @param held the connection as the write guard read it; empty once it is gone
   */
  public static ConnectionWriteAccess liveness(Optional<HeldConnection> held) {
    if (held.isEmpty() || held.get().archived()) {
      return new ConnectionWriteAccess.Refused(ConnectionRefusal.DELETED);
    }
    return ConnectionWriteAccess.GRANTED;
  }
}
