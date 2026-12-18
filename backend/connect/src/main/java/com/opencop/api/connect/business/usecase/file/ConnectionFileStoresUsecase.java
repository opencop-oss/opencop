// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.usecase.file;

import com.opencop.api.connect.ports.usecase.file.ConnectionFileStores;
import com.opencop.core.sdk.business.usecase.integration.connection.file.ConnectionFileStoreUsecase;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.gateway.storage.ConnectionFileStorage;
import com.opencop.core.sdk.ports.integration.connection.ConnectionRefusedException;
import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;
import java.util.Objects;
import java.util.UUID;

/**
 * Lends a connection's files to its tasks under the host's write guard: a write refused for a
 * connection deleted or moved to another integration fails with {@link ConnectionRefusedException},
 * as a task's refused record write does.
 */
public final class ConnectionFileStoresUsecase implements ConnectionFileStores {

  private final ConnectionFileStorage storage;
  private final GuardedConnectionWrites guardedWrites;

  public ConnectionFileStoresUsecase(
      ConnectionFileStorage storage, GuardedConnectionWrites guardedWrites) {
    this.storage = Objects.requireNonNull(storage, "storage");
    this.guardedWrites = Objects.requireNonNull(guardedWrites, "guardedWrites");
  }

  @Override
  public WritableConnectionFiles of(UUID sourceId, UUID integrationId) {
    return new ConnectionFileStoreUsecase(
        storage.forConnection(sourceId, integrationId),
        sourceId,
        integrationId,
        guardedWrites,
        reason -> new ConnectionRefusedException(sourceId, reason));
  }
}
