// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.configuration;

import com.opencop.core.api.general.business.model.connection.ConnectionMetadata;
import com.opencop.core.api.general.business.policy.connection.ConnectionIntegrationReferencePolicy;
import com.opencop.core.api.general.business.policy.connection.ConnectionSettingsPolicy;
import com.opencop.core.api.general.business.usecase.connection.integration.ConnectionIntegrationSelection;
import com.opencop.core.api.general.ports.gateway.connection.ConnectionIntegrationSettingsGateway;
import com.opencop.core.sdk.business.model.integration.connection.settings.SettingsDocument;
import com.opencop.core.sdk.business.model.integration.connection.settings.SettingsOverrides;
import com.opencop.core.sdk.business.registry.integration.connection.settings.ConnectionSettingsRegistry;
import java.util.Map;
import org.springframework.stereotype.Component;

/** Checks and stores the integration settings overrides a connection's configuration changes. */
@Component
public class ConnectionSettingsChange {

  private final ConnectionIntegrationSelection integrationSelection;
  private final ConnectionSettingsRegistry settingsRegistry;
  private final ConnectionIntegrationSettingsGateway settingsGateway;

  public ConnectionSettingsChange(
      ConnectionIntegrationSelection integrationSelection,
      ConnectionSettingsRegistry settingsRegistry,
      ConnectionIntegrationSettingsGateway settingsGateway) {
    this.integrationSelection = integrationSelection;
    this.settingsRegistry = settingsRegistry;
    this.settingsGateway = settingsGateway;
  }

  /**
   * The overrides the change stores, normalised, once they resolve against the integration's
   * declared settings exactly as on creation. A clear is always accepted, even for a connection
   * whose integration can no longer be used: it leaves the connection on the deployment defaults.
   */
  public SettingsDocument resolve(ConnectionMetadata current, Map<String, ?> document) {
    if (document.isEmpty()) {
      return SettingsDocument.empty();
    }
    var integration = ConnectionIntegrationReferencePolicy.requireBound(current);
    integrationSelection.requireSelectableForUpdate(integration);
    var resolved =
        ConnectionSettingsPolicy.requireResolved(settingsRegistry.resolve(integration, document));
    ConnectionSettingsPolicy.assertTransportAccepts(current.transportKind(), resolved);
    return resolved;
  }

  /** Replaces the connection's overrides, or deletes them when none remain. */
  public void store(ConnectionMetadata current, SettingsDocument resolved) {
    SettingsOverrides.of(resolved)
        .ifPresentOrElse(
            overrides -> settingsGateway.save(current.id(), current.integration(), overrides),
            () -> settingsGateway.delete(current.id()));
  }
}
