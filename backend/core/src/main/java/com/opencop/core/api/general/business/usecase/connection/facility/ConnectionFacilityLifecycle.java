// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.facility;

import com.opencop.core.api.general.business.model.connection.facility.ConnectionFacility;
import java.util.UUID;

/**
 * What one facility does as its connection is archived, or moves to another integration. Each
 * facility implements it once, and the flows run every facility's steps, in {@link
 * ConnectionFacility} order, so none is forgotten. A facility leaves the steps it has nothing to do
 * in as they are.
 */
public interface ConnectionFacilityLifecycle {

  /** The facility this is the lifecycle of: one lifecycle each. */
  ConnectionFacility facility();

  /** In the archive's transaction, under the connection's row lock: a failed archive undoes it. */
  default void inArchiveTransaction(UUID sourceId) {}

  /**
   * Once the archive committed, and the connection's extensions' delete hooks ran. What cannot be
   * undone, such as deleting stored material, happens here, so a failed archive keeps it. The
   * connection is already deleted, so a failure only leaves this facility's remains behind.
   *
   * @param integrationId the integration the connection was bound to, or null for none
   */
  default void afterArchiveCommitted(UUID sourceId, UUID integrationId) {}

  /**
   * Refuses a move to another integration while what the facility keeps for the connection must
   * stay with the integration it was kept for. Asked in the move's transaction, under the
   * connection's row lock, before anything leaves the integration.
   */
  default void assertIntegrationChangeAllowed(UUID sourceId) {}

  /**
   * The connection leaves the integration, in the move's transaction and under its row lock: a
   * failed move undoes it.
   */
  default void onIntegrationLeft(UUID sourceId, UUID integrationId) {}

  /**
   * Once the move off the integration committed. What cannot be undone happens here, so a failed
   * move keeps it; a failure only leaves this facility's remains behind.
   */
  default void afterIntegrationLeft(UUID sourceId, UUID integrationId) {}
}
