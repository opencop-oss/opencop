// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import com.opencop.api.connect.business.connector.ConnectorCreationContext;
import com.opencop.api.connect.ports.gateway.socket.connector.SocketConnector;
import com.opencop.api.connect.technical.gateway.capability.CapabilityFailures;
import com.opencop.api.connect.technical.gateway.resource.ConnectionResourceSupport;
import com.opencop.api.connect.technical.gateway.task.ConnectionTaskLanes;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan;
import java.time.Clock;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import org.slf4j.LoggerFactory;

/** Applies compiled connection behavior while owning the shared timing and execution resources. */
public final class ConnectionBehaviorRuntime {

  private final ScheduledThreadPoolExecutor scheduler;
  private final ExecutorService behaviorExecutor;
  private final OnConnectActionSupport actionSupport;
  private final ConnectionResourceSupport resourceSupport;
  private final ConnectionTaskLanes taskLanes;
  private final Clock clock;
  // The lane's category, so filters set on on-connect actions keep matching their failures.
  private final CapabilityFailures actionFailures =
      new CapabilityFailures(LoggerFactory.getLogger(OnConnectActionLane.class));

  public ConnectionBehaviorRuntime(
      ScheduledThreadPoolExecutor scheduler,
      ExecutorService behaviorExecutor,
      OnConnectActionSupport actionSupport,
      ConnectionResourceSupport resourceSupport,
      ConnectionTaskLanes taskLanes,
      Clock clock) {
    this.scheduler = Objects.requireNonNull(scheduler, "scheduler");
    this.behaviorExecutor = Objects.requireNonNull(behaviorExecutor, "behaviorExecutor");
    this.actionSupport = Objects.requireNonNull(actionSupport, "actionSupport");
    this.resourceSupport = Objects.requireNonNull(resourceSupport, "resourceSupport");
    this.taskLanes = Objects.requireNonNull(taskLanes, "taskLanes");
    this.clock = Objects.requireNonNull(clock, "clock");
  }

  /**
   * Opens a session on an integration-backed connector, even when its plan is empty, so a later
   * change of its effective settings can swap the plan, and of its extension records run its
   * actions again, without reconnecting.
   *
   * @param context the connection the connector runs, which binds to an integration
   * @param plans resolves the connection's settings and compiles its plan when they change
   * @param effectiveSettings the effective settings the plan was compiled from
   */
  ConnectionSession openSession(
      SocketConnector raw,
      ConnectorCreationContext context,
      ConnectionPlans plans,
      ConnectionBehaviorPlan plan,
      Object effectiveSettings) {
    Objects.requireNonNull(raw, "raw");
    Objects.requireNonNull(context.integration(), "context.integration");
    var resources =
        resourceSupport.forConnection(context.sourceId(), context.integration(), context.spec());
    return new ConnectionSession(
        raw,
        resources,
        plans,
        plan,
        effectiveSettings,
        new OnConnectActionLane(
            context.sourceId(),
            new OnConnectActionHost(resources),
            behaviorExecutor,
            actionSupport.invocation(),
            actionSupport::timeLimit,
            context.records(),
            actionFailures),
        taskLanes,
        scheduler,
        behaviorExecutor,
        clock);
  }

  /**
   * Releases a connection that stopped running here: its running tasks are handed back, and the
   * failures of its actions forgotten.
   */
  public void release(UUID sourceId) {
    taskLanes.abandon(sourceId);
    actionFailures.forget(sourceId);
  }
}
