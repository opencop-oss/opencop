// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection;

/** Why the host refused a write to a connection's facilities. */
public enum ConnectionRefusal {
  /** The connection was deleted. */
  DELETED,
  /** The connection was moved to another integration than the writer's. */
  REBOUND
}
