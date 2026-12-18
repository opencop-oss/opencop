// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.usecase.task;

import com.opencop.core.sdk.ports.integration.connection.ConnectionRefusedException;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import java.util.UUID;

/**
 * The connection tasks the capabilities of the connections this instance runs ask for, stored as
 * every host dispatcher stores them.
 */
public interface TaskDispatch {

  /**
   * Task dispatch on one connection, for its integration. A dispatch the host refuses, once the
   * connection is deleted or bound to another integration, throws {@link
   * ConnectionRefusedException}.
   */
  ConnectionTasks of(UUID sourceId, UUID integrationId);
}
