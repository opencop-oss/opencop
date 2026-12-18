// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import com.opencop.api.connect.technical.gateway.resource.ConnectionResources;
import com.opencop.api.connect.technical.gateway.task.ConnectionTaskLanes;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan.TaskHandlerStep;
import java.util.Map;
import java.util.Objects;

/**
 * A session's task lane: bound with its plan's handlers while the session is connected, so the lane
 * claims for the connection then only; tasks already running go on when it closes. Binding never
 * waits on the database.
 */
final class TaskLaneBinder implements SessionObserver {

  private final ConnectionTaskLanes lanes;
  private final ConnectionResources resources;
  private Map<String, TaskHandlerStep> handlers = Map.of();
  private ConnectionTaskLanes.Registration registration;

  /**
   * @param resources the connection's resources, which name the integration whose tasks it claims
   */
  TaskLaneBinder(ConnectionTaskLanes lanes, ConnectionResources resources) {
    this.lanes = Objects.requireNonNull(lanes, "lanes");
    this.resources = Objects.requireNonNull(resources, "resources");
  }

  @Override
  public void planned(ConnectionBehaviorPlan plan) {
    handlers = plan.taskHandlers();
  }

  /**
   * Binds the lane, and hands back its wake-up: tasks dispatched while the connection was down, or
   * before this instance ran it, run now.
   */
  @Override
  public Announcement connected() {
    registration =
        lanes.bind(resources.sourceId(), new ConnectionTaskLanes.Binding(resources, handlers));
    return _ -> lanes.wake(resources.sourceId());
  }

  @Override
  public void closed() {
    if (registration != null) {
      registration.close();
      registration = null;
    }
  }
}
