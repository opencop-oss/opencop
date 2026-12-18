// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension.secret;

import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;
import com.opencop.core.api.general.business.usecase.connection.extension.ExtensionFacilityProvider;
import com.opencop.core.api.general.ports.gateway.connection.extension.ExtensionSecretGateway;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableExtensionSecretEntry;

/** The secret entry an extension keeps on a connection, as its context lends it. */
public final class ExtensionSecretEntryStores
    implements ExtensionFacilityProvider<WritableExtensionSecretEntry> {

  private final ExtensionSecretGateway extensionSecrets;
  private final GuardedConnectionWrites guardedWrites;

  public ExtensionSecretEntryStores(
      ExtensionSecretGateway extensionSecrets, GuardedConnectionWrites guardedWrites) {
    this.extensionSecrets = extensionSecrets;
    this.guardedWrites = guardedWrites;
  }

  @Override
  public WritableExtensionSecretEntry lend(ExtensionScope scope) {
    return new ExtensionSecretEntryUsecase(
        scope.sourceId(),
        scope.integration(),
        scope.extensionId(),
        extensionSecrets,
        guardedWrites);
  }
}
