// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection.task;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import java.util.Objects;

/** What dispatching a connection task did. */
public sealed interface ConnectionTaskDispatch {

  /** The task was stored, and the Connect instance running its connection woken. */
  ConnectionTaskDispatch DISPATCHED = new Dispatched();

  /** A task of the same kind and dedupe key was already pending or running: nothing was added. */
  ConnectionTaskDispatch ALREADY_PENDING = new AlreadyPending();

  record Dispatched() implements ConnectionTaskDispatch {}

  record AlreadyPending() implements ConnectionTaskDispatch {}

  /** Nothing was stored: the connection is gone, archived, or bound to another integration. */
  record Refused(ConnectionRefusal reason) implements ConnectionTaskDispatch {

    public Refused {
      Objects.requireNonNull(reason, "reason");
    }
  }
}
