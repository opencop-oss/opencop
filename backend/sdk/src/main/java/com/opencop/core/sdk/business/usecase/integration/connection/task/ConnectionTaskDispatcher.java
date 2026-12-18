// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.usecase.integration.connection.task;

import com.opencop.core.sdk.business.model.integration.connection.task.ConnectionTaskDispatch;
import com.opencop.core.sdk.business.model.integration.connection.task.PreparedTask;
import com.opencop.core.sdk.business.policy.integration.connection.ConnectionWritePolicy;
import com.opencop.core.sdk.business.policy.integration.connection.task.ConnectionTaskPolicy;
import com.opencop.core.sdk.ports.gateway.connection.task.ConnectionTaskStore;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskRequest;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Dispatches connection tasks for every module that asks for them: an extension's operation, or a
 * mapper's reports. A task is checked against the host's limits as it is prepared, so the caller
 * can fail the work that asked for it alone. It is then stored only while its connection is live
 * and bound to the integration that dispatched it, at most once per kind and dedupe key while it is
 * pending or running, and wakes the Connect instance running the connection.
 */
public final class ConnectionTaskDispatcher {

  private final ConnectionTaskStore store;

  public ConnectionTaskDispatcher(ConnectionTaskStore store) {
    this.store = Objects.requireNonNull(store, "store");
  }

  /**
   * The task, encoded as it is stored.
   *
   * @param integrationId the integration dispatching it, whose handler of its kind runs it
   * @throws IllegalArgumentException when its payload is over the host's limit: a bug in the
   *     integration
   */
  public PreparedTask prepare(UUID sourceId, UUID integrationId, ConnectionTaskRequest request) {
    var encoded = store.encode(request.payload());
    ConnectionTaskPolicy.requireStorable(encoded);
    return new PreparedTask(
        sourceId, integrationId, request.kind().name(), request.dedupeKey(), encoded);
  }

  /**
   * Prepares the task and stores it.
   *
   * @param integrationId the integration dispatching it, whose handler of its kind runs it
   * @throws IllegalArgumentException when its payload is over the host's limit: a bug in the
   *     integration
   */
  public ConnectionTaskDispatch dispatch(
      UUID sourceId, UUID integrationId, ConnectionTaskRequest request) {
    return dispatchAll(List.of(prepare(sourceId, integrationId, request))).getFirst();
  }

  /**
   * Stores the tasks together, so a failure stores none of them and storing them again is safe.
   *
   * @return what dispatching each task did, in order
   */
  public List<ConnectionTaskDispatch> dispatchAll(List<PreparedTask> tasks) {
    if (tasks.isEmpty()) {
      return List.of();
    }
    return store.storeAll(
        tasks,
        (task, connection) -> ConnectionWritePolicy.access(connection, task.integrationId()));
  }
}
