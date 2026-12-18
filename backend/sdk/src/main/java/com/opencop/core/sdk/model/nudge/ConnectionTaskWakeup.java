// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.nudge;

/**
 * The Postgres channel on which a stored connection task wakes the Connect instance running its
 * connection. The payload is the connection's source id. Every Connect instance listens, and those
 * not running the connection ignore it. A lost wake-up delays the task until the next sweep.
 */
public final class ConnectionTaskWakeup {

  public static final String CHANNEL = "opencop_connect_task_wakeups";

  private ConnectionTaskWakeup() {}
}
