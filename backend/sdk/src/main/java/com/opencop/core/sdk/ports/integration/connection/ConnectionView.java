// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection;

import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.ports.gateway.secrets.SecretReader;
import java.util.UUID;

/**
 * What a context the host lends a capability knows about its connection: which connection it is,
 * the integration it is bound to, and how it is set up. The host confines everything here to this
 * connection.
 *
 * @param <S> the effective settings type of the connection's schema
 */
public interface ConnectionView<S> {

  UUID sourceId();

  /** The integration schema version the connection binds to. */
  IntegrationConnectionSchemaReference integration();

  /** The connection's effective settings: its overrides on the deployment defaults. */
  S settings();

  /** How the connection reaches its upstream, as configured, its secret references included. */
  ConnectionSpec setup();

  /**
   * Reads the secret material the connection's setup references, such as its client certificate, to
   * build the capability's own clients with; a reference the setup does not name reads nothing.
   */
  SecretReader setupSecrets();
}
