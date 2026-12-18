// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.task;

import java.util.UUID;

/** Runs the connection tasks of the connections this instance runs. */
public interface ConnectionTaskExecution {

  /** Claims the connection's tasks that are due, when it runs here and is connected. */
  void wake(UUID sourceId);
}
