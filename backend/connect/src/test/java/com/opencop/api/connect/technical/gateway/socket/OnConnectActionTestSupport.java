// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import com.opencop.api.connect.business.connector.ConnectorCreationContext;
import com.opencop.api.connect.technical.gateway.capability.CapabilityTestSupport;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.connection.spec.security.NoSecurity;
import com.opencop.core.sdk.model.connection.spec.transport.TcpConfig;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Connections and on-connect action support for behavior runtime tests. */
public final class OnConnectActionTestSupport {

  public static final UUID INTEGRATION_ID = UUID.fromString("c9569448-d9fa-4fde-82af-81338d997dd2");
  public static final Duration ACTION_TIMEOUT = Duration.ofSeconds(5);

  private OnConnectActionTestSupport() {}

  /** Support for runtimes whose actions, if any, run within the default timeout. */
  public static OnConnectActionSupport noActionSupport() {
    return new OnConnectActionSupport(
        ACTION_TIMEOUT, ACTION_TIMEOUT, CapabilityTestSupport.invocation());
  }

  /**
   * Plans for a connection whose stored settings never resolve again, so its session keeps the plan
   * it started with.
   */
  static ConnectionPlans keptPlan() {
    return new ConnectionPlans() {
      @Override
      public Optional<Object> settings(ConnectorCreationContext context) {
        return Optional.empty();
      }

      @Override
      public ConnectionBehaviorPlan planFor(
          ConnectorCreationContext context, Object effectiveSettings) {
        throw new AssertionError("A kept plan is never compiled again");
      }
    };
  }

  /** A plain TCP connection of the test integration, its integration keeping no record on it. */
  public static ConnectorCreationContext context(UUID sourceId) {
    return new ConnectorCreationContext(
        sourceId,
        new ConnectionSpec(
            new TcpConfig("127.0.0.1", 8087, 3000, 1000, true, null, new NoSecurity())),
        new IntegrationConnectionSchemaReference(INTEGRATION_ID, 1),
        Optional.empty(),
        List.of());
  }
}
