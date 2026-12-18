// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.facility;

import com.opencop.core.api.general.business.model.connection.facility.ConnectionFacility;
import com.opencop.core.sdk.ports.gateway.connection.task.ConnectionTaskStore;
import java.util.UUID;

/**
 * The work a connection's integration asked the Connect instance running it to do. No instance runs
 * an archived connection, and only the integration that asked runs its tasks, so they go with the
 * archive and with a move.
 */
public final class TasksFacilityLifecycle implements ConnectionFacilityLifecycle {

  private final ConnectionTaskStore tasks;

  public TasksFacilityLifecycle(ConnectionTaskStore tasks) {
    this.tasks = tasks;
  }

  @Override
  public ConnectionFacility facility() {
    return ConnectionFacility.TASKS;
  }

  @Override
  public void inArchiveTransaction(UUID sourceId) {
    tasks.deleteAll(sourceId);
  }

  /** A connection's tasks are all its integration's, so the move deletes every one. */
  @Override
  public void onIntegrationLeft(UUID sourceId, UUID integrationId) {
    tasks.deleteAll(sourceId);
  }
}
