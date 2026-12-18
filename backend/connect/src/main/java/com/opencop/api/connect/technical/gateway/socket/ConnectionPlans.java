// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import com.opencop.api.connect.business.connector.ConnectorCreationContext;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan;
import java.util.Optional;

/** Resolves a running connection's integration settings, and compiles the plan they call for. */
interface ConnectionPlans {

  /** The connection's effective settings, or empty when its stored overrides no longer resolve. */
  Optional<Object> settings(ConnectorCreationContext context);

  /** The plan the connection runs on these effective settings. */
  ConnectionBehaviorPlan planFor(ConnectorCreationContext context, Object effectiveSettings);
}
