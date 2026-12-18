// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.usecase.record;

import com.opencop.api.connect.ports.usecase.record.ExtensionRecords;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.extension.RecordScope;
import com.opencop.core.sdk.business.usecase.integration.connection.extension.ConnectionRecordStores;
import com.opencop.core.sdk.ports.integration.connection.ConnectionRefusedException;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionRecords;
import java.util.Objects;
import java.util.UUID;

/**
 * Extension records as tasks write them: written as Core's extension operations write them, as no
 * user, and refused with {@link ConnectionRefusedException} once the connection is deleted or bound
 * to another integration than the records'.
 */
public final class ExtensionRecordsUsecase implements ExtensionRecords {

  private final ConnectionRecordStores stores;

  public ExtensionRecordsUsecase(ConnectionRecordStores stores) {
    this.stores = Objects.requireNonNull(stores, "stores");
  }

  @Override
  public WritableConnectionRecords of(
      UUID sourceId, IntegrationConnectionSchemaReference integration, String extensionId) {
    return stores.forScope(
        new RecordScope(sourceId, integration.integrationId(), extensionId),
        null,
        reason -> new ConnectionRefusedException(sourceId, reason));
  }
}
