// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.secrets;

import com.opencop.core.sdk.business.model.integration.StableKeySyntax;
import java.util.Objects;
import java.util.UUID;

/**
 * Where an extension's secret entry on a connection lives in the secret store, beside the
 * connection's own material. The path is built from the connection, the integration and the
 * extension alone, so two integrations declaring one extension name never share an entry, and Core,
 * which writes the entry, and Connect, which reads it, agree on it.
 */
public final class ExtensionSecretEntryPath {

  private static final String ENTRY_PATH = "opencop/shared/connect/%s/extensions/%s/%s";

  private ExtensionSecretEntryPath() {}

  /**
   * @throws IllegalArgumentException when the extension id is not lowercase kebab-case, which would
   *     let it name another path
   */
  public static String of(UUID sourceId, UUID integrationId, String extensionId) {
    Objects.requireNonNull(sourceId, "sourceId");
    Objects.requireNonNull(integrationId, "integrationId");
    if (!StableKeySyntax.isValid(extensionId)) {
      throw new IllegalArgumentException(
          "Extension id must be " + StableKeySyntax.DESCRIPTION + ": " + extensionId);
    }
    return ENTRY_PATH.formatted(sourceId, integrationId, extensionId);
  }
}
