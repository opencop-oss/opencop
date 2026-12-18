// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension.task;

import com.opencop.core.api.general.business.policy.connection.ConfinedWritePolicy;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.task.ConnectionTaskDispatch;
import com.opencop.core.sdk.business.usecase.integration.connection.task.ConnectionTaskDispatcher;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskRequest;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.TaskKind;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import java.util.UUID;

/**
 * Dispatches the tasks an extension asks for on its connection, for the integration it was invoked
 * for, so none is stored for a connection being deleted or bound to another integration.
 */
public final class ConnectionTasksUsecase implements ConnectionTasks {

  private static final String OPERATION = "dispatch connection tasks";

  private final UUID sourceId;
  private final IntegrationConnectionSchemaReference integration;
  private final ConnectionTaskDispatcher dispatcher;

  public ConnectionTasksUsecase(
      UUID sourceId,
      IntegrationConnectionSchemaReference integration,
      ConnectionTaskDispatcher dispatcher) {
    this.sourceId = sourceId;
    this.integration = integration;
    this.dispatcher = dispatcher;
  }

  @Override
  public <P extends Record> void dispatch(TaskKind<P> kind, P payload) {
    var outcome =
        dispatcher.dispatch(
            sourceId, integration.integrationId(), ConnectionTaskRequest.of(kind, payload));
    if (outcome instanceof ConnectionTaskDispatch.Refused(var reason)) {
      throw ConfinedWritePolicy.refusal(reason, integration, OPERATION);
    }
  }
}
