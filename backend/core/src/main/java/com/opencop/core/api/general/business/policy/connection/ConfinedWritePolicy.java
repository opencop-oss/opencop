// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.policy.connection;

import com.opencop.core.api.general.business.policy.ResourceLifecyclePolicy;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.policy.integration.connection.ConnectionWritePolicy;
import java.util.Optional;

/**
 * How Core answers a write to a connection's facilities the host refuses: as it answers any change
 * to an archived data source, or to a connection moved to another integration than the one the
 * extension was invoked for.
 */
public final class ConfinedWritePolicy {

  private ConfinedWritePolicy() {}

  /**
   * @param held the connection as the write guard read it; empty once it is gone
   * @param invoked the integration whose extension writes
   * @param operation what the write does, named in the refusal of a deleted connection
   */
  public static void assertGranted(
      Optional<HeldConnection> held,
      IntegrationConnectionSchemaReference invoked,
      String operation) {
    if (ConnectionWritePolicy.access(held, invoked.integrationId())
        instanceof ConnectionWriteAccess.Refused(var reason)) {
      throw refusal(reason, invoked, operation);
    }
  }

  /**
   * The failure answering a write the host refused for that reason.
   *
   * @param invoked the integration whose extension writes
   * @param operation what the write does, named in the refusal of a deleted connection
   */
  public static RuntimeException refusal(
      ConnectionRefusal reason, IntegrationConnectionSchemaReference invoked, String operation) {
    return switch (reason) {
      case DELETED -> ResourceLifecyclePolicy.archivedDataSource(operation);
      case REBOUND -> ConnectionIntegrationReferencePolicy.unavailableTo(invoked);
    };
  }
}
