// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension.file;

import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;
import com.opencop.core.api.general.business.policy.connection.ConfinedWritePolicy;
import com.opencop.core.api.general.business.usecase.connection.extension.ExtensionFacilityProvider;
import com.opencop.core.sdk.business.usecase.integration.connection.file.ConnectionFileStoreUsecase;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.gateway.storage.ConnectionFileStorage;
import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;

/**
 * The files an integration keeps on a connection, as an extension's context lends them: stored or
 * deleted only while the connection is live and bound to the integration the extension was invoked
 * for.
 */
public final class ExtensionFileStores
    implements ExtensionFacilityProvider<WritableConnectionFiles> {

  private static final String OPERATION = "store connection files";

  private final ConnectionFileStorage storage;
  private final GuardedConnectionWrites guardedWrites;

  public ExtensionFileStores(ConnectionFileStorage storage, GuardedConnectionWrites guardedWrites) {
    this.storage = storage;
    this.guardedWrites = guardedWrites;
  }

  @Override
  public WritableConnectionFiles lend(ExtensionScope scope) {
    var sourceId = scope.sourceId();
    var integration = scope.integration();
    return new ConnectionFileStoreUsecase(
        storage.forConnection(sourceId, integration.integrationId()),
        sourceId,
        integration.integrationId(),
        guardedWrites,
        reason -> ConfinedWritePolicy.refusal(reason, integration, OPERATION));
  }
}
