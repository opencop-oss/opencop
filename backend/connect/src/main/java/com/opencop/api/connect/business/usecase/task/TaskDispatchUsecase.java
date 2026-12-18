// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.usecase.task;

import com.opencop.api.connect.ports.usecase.task.TaskDispatch;
import com.opencop.core.sdk.business.model.integration.connection.task.ConnectionTaskDispatch;
import com.opencop.core.sdk.business.usecase.integration.connection.task.ConnectionTaskDispatcher;
import com.opencop.core.sdk.ports.integration.connection.ConnectionRefusedException;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskRequest;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.TaskKind;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import java.util.Objects;
import java.util.UUID;

/**
 * Dispatches connection tasks for the connections this instance runs, through the host's
 * dispatcher.
 */
public final class TaskDispatchUsecase implements TaskDispatch {

  private final ConnectionTaskDispatcher dispatcher;

  public TaskDispatchUsecase(ConnectionTaskDispatcher dispatcher) {
    this.dispatcher = Objects.requireNonNull(dispatcher, "dispatcher");
  }

  @Override
  public ConnectionTasks of(UUID sourceId, UUID integrationId) {
    return new ConnectionTasks() {
      @Override
      public <P extends Record> void dispatch(TaskKind<P> kind, P payload) {
        if (dispatcher.dispatch(sourceId, integrationId, ConnectionTaskRequest.of(kind, payload))
            instanceof ConnectionTaskDispatch.Refused(var reason)) {
          throw new ConnectionRefusedException(sourceId, reason);
        }
      }
    };
  }
}
