// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.task;

import com.opencop.core.sdk.business.model.integration.connection.task.ConnectionTaskDispatch;
import com.opencop.core.sdk.business.model.integration.connection.task.PreparedTask;
import com.opencop.core.sdk.business.policy.integration.connection.task.ConnectionTaskPolicy;
import com.opencop.core.sdk.business.usecase.integration.connection.task.ConnectionTaskDispatcher;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskRequest;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Records the connection tasks a raw batch's mappers ask for. Each record's tasks are prepared as
 * it is mapped, so a task breaking the host's limits fails its own record only; the batch's tasks
 * are then dispatched together, before the batch is published. A task is stored only while its
 * source is live and bound to its mapper's integration, which runs it; any other is logged and
 * dropped.
 */
public class ConnectionTaskRecorder {

  private static final Logger log = LoggerFactory.getLogger(ConnectionTaskRecorder.class);

  private final ConnectionTaskDispatcher dispatcher;

  public ConnectionTaskRecorder(ConnectionTaskDispatcher dispatcher) {
    this.dispatcher = dispatcher;
  }

  /**
   * The tasks the source's mapper asked for, ready to store.
   *
   * @param integrationId the mapper's integration, which runs them; null for a mapper of none
   * @throws IllegalArgumentException when one breaks the host's limits, or the mapper belongs to no
   *     integration to run them: a bug in the mapper
   */
  public List<PreparedTask> mapped(
      UUID sourceId, UUID integrationId, List<ConnectionTaskRequest> requested) {
    if (requested.isEmpty()) {
      return List.of();
    }
    var integration = ConnectionTaskPolicy.requireRunner(integrationId);
    return requested.stream().map(task -> dispatcher.prepare(sourceId, integration, task)).toList();
  }

  /** Stores the batch's tasks, adding none already pending; a failure retries the batch. */
  public void recordBatch(List<PreparedTask> tasks) {
    var outcomes = dispatcher.dispatchAll(tasks);
    for (var i = 0; i < outcomes.size(); i++) {
      if (outcomes.get(i) instanceof ConnectionTaskDispatch.Refused(var reason)) {
        var task = tasks.get(i);
        log.info(
            "Connection task {} of source {} not stored: refused as {}",
            task.kind(),
            task.sourceId(),
            reason);
      }
    }
  }
}
