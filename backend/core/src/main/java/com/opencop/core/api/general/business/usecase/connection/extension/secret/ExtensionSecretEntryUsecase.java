// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension.secret;

import com.opencop.core.api.general.business.policy.connection.ConfinedWritePolicy;
import com.opencop.core.api.general.ports.gateway.connection.extension.ExtensionSecretGateway;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableExtensionSecretEntry;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * One extension's secret entry on one connection. A deleted connection's entry stays readable for
 * its delete hooks, which run before the entry itself is deleted, but is never written again.
 *
 * <p>A write holds the connection through the host's write guard, which deleting the connection or
 * moving it to another integration waits on, and is refused once either happened: a write racing
 * them either lands before, and is deleted with the connection's other entries, or is refused. The
 * entry is replaced whole, so writes to it need not wait for each other.
 */
public final class ExtensionSecretEntryUsecase implements WritableExtensionSecretEntry {

  private static final String OPERATION = "write extension secrets";

  private final UUID sourceId;
  private final IntegrationConnectionSchemaReference integration;
  private final String extensionId;
  private final ExtensionSecretGateway gateway;
  private final GuardedConnectionWrites writes;

  public ExtensionSecretEntryUsecase(
      UUID sourceId,
      IntegrationConnectionSchemaReference integration,
      String extensionId,
      ExtensionSecretGateway gateway,
      GuardedConnectionWrites writes) {
    this.sourceId = sourceId;
    this.integration = integration;
    this.extensionId = extensionId;
    this.gateway = gateway;
    this.writes = writes;
  }

  @Override
  public Map<String, String> read() {
    return gateway.read(sourceId, integration.integrationId(), extensionId);
  }

  @Override
  public void replace(Map<String, String> secrets) {
    Objects.requireNonNull(secrets, "secrets");
    secrets.forEach(ExtensionSecretEntryUsecase::requireEntry);
    var copy = Map.copyOf(secrets);
    holding(
        () -> {
          if (copy.isEmpty()) {
            gateway.delete(sourceId, integration.integrationId(), extensionId);
          } else {
            gateway.replace(sourceId, integration.integrationId(), extensionId, copy);
          }
        });
  }

  @Override
  public void delete() {
    holding(() -> gateway.delete(sourceId, integration.integrationId(), extensionId));
  }

  private void holding(Runnable write) {
    writes.holding(
        sourceId,
        held -> {
          ConfinedWritePolicy.assertGranted(held, integration, OPERATION);
          write.run();
          return null;
        });
  }

  private static void requireEntry(String key, String value) {
    if (key == null || key.isBlank() || value == null) {
      throw new IllegalArgumentException("Each secret needs a non-blank key and a value");
    }
  }
}
