// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension.record;

import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;
import com.opencop.core.api.general.business.policy.connection.ConfinedWritePolicy;
import com.opencop.core.api.general.business.usecase.connection.extension.ExtensionFacilityProvider;
import com.opencop.core.sdk.business.model.integration.connection.extension.RecordScope;
import com.opencop.core.sdk.business.usecase.integration.connection.extension.ConnectionRecordStores;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionRecords;

/**
 * The records an extension keeps on a connection, as its context lends them: written as every host
 * writer writes them, by the caller, and refused as Core refuses any extension write once the
 * connection is deleted or bound to another integration than the one the extension was invoked for.
 */
public final class ExtensionRecordStores
    implements ExtensionFacilityProvider<WritableConnectionRecords> {

  private static final String OPERATION = "write extension records";

  private final ConnectionRecordStores stores;

  public ExtensionRecordStores(ConnectionRecordStores stores) {
    this.stores = stores;
  }

  @Override
  public WritableConnectionRecords lend(ExtensionScope scope) {
    var integration = scope.integration();
    return stores.forScope(
        new RecordScope(scope.sourceId(), integration.integrationId(), scope.extensionId()),
        scope.caller().userId(),
        reason -> ConfinedWritePolicy.refusal(reason, integration, OPERATION));
  }
}
