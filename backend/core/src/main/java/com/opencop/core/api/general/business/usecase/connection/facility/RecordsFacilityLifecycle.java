// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.facility;

import com.opencop.core.api.general.business.model.connection.facility.ConnectionFacility;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionExceptionCodes;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionManagementException;
import com.opencop.core.sdk.ports.gateway.record.ConnectionRecordGateway;
import java.util.UUID;

/**
 * The records a connection's extensions keep: user data in the shape of the integration that wrote
 * it, so they keep the connection on that integration. An archive keeps them, for history.
 */
public final class RecordsFacilityLifecycle implements ConnectionFacilityLifecycle {

  private final ConnectionRecordGateway records;

  public RecordsFacilityLifecycle(ConnectionRecordGateway records) {
    this.records = records;
  }

  @Override
  public ConnectionFacility facility() {
    return ConnectionFacility.RECORDS;
  }

  @Override
  public void assertIntegrationChangeAllowed(UUID sourceId) {
    if (records.existsFor(sourceId)) {
      throw new ConnectionManagementException(ConnectionExceptionCodes.CONNECTION_RECORDS_PRESENT);
    }
  }
}
