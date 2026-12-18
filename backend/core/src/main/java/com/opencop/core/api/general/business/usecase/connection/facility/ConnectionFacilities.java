// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.facility;

import com.opencop.core.api.general.business.model.connection.facility.ConnectionFacility;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Runs a lifecycle step of every facility a connection has, in {@link ConnectionFacility} order.
 * Steps inside a transaction fail it; steps after a commit cannot, so each one's failure is logged
 * and the next still runs.
 */
public final class ConnectionFacilities {

  private static final Logger log = LoggerFactory.getLogger(ConnectionFacilities.class);
  private static final String DELETION = "deletion";
  private static final String MOVE = "move";

  private final List<ConnectionFacilityLifecycle> lifecycles;

  /**
   * @throws IllegalArgumentException when two lifecycles are of the same facility, or a facility
   *     has none
   */
  public ConnectionFacilities(List<ConnectionFacilityLifecycle> lifecycles) {
    var covered = EnumSet.noneOf(ConnectionFacility.class);
    for (var lifecycle : lifecycles) {
      if (!covered.add(lifecycle.facility())) {
        throw new IllegalArgumentException(
            "Two lifecycles of facility " + lifecycle.facility() + " are registered");
      }
    }
    if (!covered.equals(EnumSet.allOf(ConnectionFacility.class))) {
      throw new IllegalArgumentException(
          "No lifecycle is registered for facilities " + EnumSet.complementOf(covered));
    }
    this.lifecycles =
        lifecycles.stream()
            .sorted(Comparator.comparing(ConnectionFacilityLifecycle::facility))
            .toList();
  }

  /** In the archive's transaction. */
  public void inArchiveTransaction(UUID sourceId) {
    lifecycles.forEach(lifecycle -> lifecycle.inArchiveTransaction(sourceId));
  }

  /**
   * Once the archive committed, and the delete hooks ran.
   *
   * @param integrationId the integration the connection was bound to, or null for none
   */
  public void afterArchiveCommitted(UUID sourceId, UUID integrationId) {
    afterCommit(
        sourceId, DELETION, lifecycle -> lifecycle.afterArchiveCommitted(sourceId, integrationId));
  }

  /**
   * Refuses a move to another integration while a facility keeps what must stay with the
   * integration: the first, in order, names the refusal.
   */
  public void assertIntegrationChangeAllowed(UUID sourceId) {
    lifecycles.forEach(lifecycle -> lifecycle.assertIntegrationChangeAllowed(sourceId));
  }

  /** In the move's transaction, as the connection leaves the integration. */
  public void onIntegrationLeft(UUID sourceId, UUID integrationId) {
    lifecycles.forEach(lifecycle -> lifecycle.onIntegrationLeft(sourceId, integrationId));
  }

  /** Once the move off the integration committed. */
  public void afterIntegrationLeft(UUID sourceId, UUID integrationId) {
    afterCommit(
        sourceId, MOVE, lifecycle -> lifecycle.afterIntegrationLeft(sourceId, integrationId));
  }

  private void afterCommit(
      UUID sourceId, String change, Consumer<ConnectionFacilityLifecycle> step) {
    for (var lifecycle : lifecycles) {
      try {
        step.accept(lifecycle);
      } catch (RuntimeException failure) {
        log.warn(
            "The {} of connection {} committed, but its {} could not be released: {}",
            change,
            sourceId,
            lifecycle.facility(),
            failure.getMessage(),
            failure);
      }
    }
  }
}
