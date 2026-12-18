// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.model.connection.extension;

import com.opencop.core.api.general.business.model.Caller;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.ports.gateway.secrets.SecretReader;
import java.util.Objects;
import java.util.UUID;

/**
 * What one call into an extension is about: the connection as the extension sees it, the extension,
 * and who calls. An operation's invocation and a delete hook differ only here: a delete hook reads
 * the connection as it was captured before its deletion.
 *
 * @param settings the connection's effective settings
 * @param setupSecrets reads the secret material the connection's setup references, and only that
 */
public record ExtensionScope(
    UUID sourceId,
    IntegrationConnectionSchemaReference integration,
    Object settings,
    ConnectionSpec setup,
    SecretReader setupSecrets,
    String extensionId,
    Caller caller) {

  public ExtensionScope {
    Objects.requireNonNull(sourceId, "sourceId");
    Objects.requireNonNull(integration, "integration");
    Objects.requireNonNull(settings, "settings");
    Objects.requireNonNull(setup, "setup");
    Objects.requireNonNull(setupSecrets, "setupSecrets");
    Objects.requireNonNull(extensionId, "extensionId");
    Objects.requireNonNull(caller, "caller");
  }

  /** The same call, about another extension of the same integration. */
  public ExtensionScope withExtension(String otherExtensionId) {
    return new ExtensionScope(
        sourceId, integration, settings, setup, setupSecrets, otherExtensionId, caller);
  }
}
