// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.facility;

import com.opencop.core.api.general.business.model.connection.facility.ConnectionFacility;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupGateway;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The memberships and Group Observations recorded for a connection's objects. An archive ends its
 * memberships: no object belongs to its groups any more. A move clears both, since the new
 * integration may reuse the left one's keys and its groups must not inherit what the left one
 * recorded. The processor's recording holds the connection through the write guard, which the
 * archive and the move wait on, so no batch straddles them.
 */
public final class MembershipsFacilityLifecycle implements ConnectionFacilityLifecycle {

  private static final Logger log = LoggerFactory.getLogger(MembershipsFacilityLifecycle.class);

  private final ObjectGroupGateway objectGroups;

  public MembershipsFacilityLifecycle(ObjectGroupGateway objectGroups) {
    this.objectGroups = objectGroups;
  }

  @Override
  public ConnectionFacility facility() {
    return ConnectionFacility.MEMBERSHIPS;
  }

  @Override
  public void inArchiveTransaction(UUID sourceId) {
    objectGroups.deleteMemberships(sourceId);
  }

  @Override
  public void onIntegrationLeft(UUID sourceId, UUID integrationId) {
    objectGroups.deleteMemberships(sourceId);
    objectGroups.deleteObservations(sourceId);
    log.info(
        "Connection {} leaves integration {}: its Object Group memberships and observations are"
            + " cleared with the move",
        sourceId,
        integrationId);
  }
}
