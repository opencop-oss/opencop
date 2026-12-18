// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.task;

import static org.mockito.Mockito.mock;

import com.opencop.api.connect.ports.usecase.task.RunConnectionTasks;
import com.opencop.api.connect.technical.gateway.capability.CapabilityTestSupport;
import com.opencop.core.sdk.technical.gateway.db.task.ConnectionTaskPayloads;
import tools.jackson.databind.ObjectMapper;

/** Task lanes for tests of everything but connection tasks. */
public final class ConnectionTaskTestSupport {

  private ConnectionTaskTestSupport() {}

  /** Lanes that never claim a task, so nothing ever runs on them. */
  public static ConnectionTaskLanes noTasks() {
    return new ConnectionTaskLanes(
        mock(RunConnectionTasks.class),
        1,
        1,
        new ConnectionTaskAttempts(
            new ConnectionTaskPayloads(new ObjectMapper()), CapabilityTestSupport.invocation()));
  }
}
