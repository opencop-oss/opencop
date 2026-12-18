// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection;

import java.util.Objects;

/** Whether a write to a connection's facilities may go ahead, as the write guard answers. */
public sealed interface ConnectionWriteAccess {

  /** The connection is live and bound to the writer's integration. */
  ConnectionWriteAccess GRANTED = new Granted();

  /** The write may go ahead. */
  record Granted() implements ConnectionWriteAccess {}

  /** The write may not go ahead, for that reason. */
  record Refused(ConnectionRefusal reason) implements ConnectionWriteAccess {

    public Refused {
      Objects.requireNonNull(reason, "reason");
    }
  }
}
