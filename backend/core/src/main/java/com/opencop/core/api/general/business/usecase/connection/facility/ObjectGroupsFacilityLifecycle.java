// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.facility;

import com.opencop.core.api.general.business.model.connection.facility.ConnectionFacility;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupGateway;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionExceptionCodes;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionManagementException;
import java.util.UUID;

/**
 * The Object Groups a connection's integration created, under keys only it knows the meaning of, so
 * they keep the connection on that integration. An archive keeps them, as it keeps records.
 */
public final class ObjectGroupsFacilityLifecycle implements ConnectionFacilityLifecycle {

  private final ObjectGroupGateway objectGroups;

  public ObjectGroupsFacilityLifecycle(ObjectGroupGateway objectGroups) {
    this.objectGroups = objectGroups;
  }

  @Override
  public ConnectionFacility facility() {
    return ConnectionFacility.OBJECT_GROUPS;
  }

  @Override
  public void assertIntegrationChangeAllowed(UUID sourceId) {
    if (objectGroups.existsFor(sourceId)) {
      throw new ConnectionManagementException(
          ConnectionExceptionCodes.CONNECTION_OBJECT_GROUPS_PRESENT);
    }
  }
}
