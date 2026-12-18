// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.connection.task;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.model.integration.connection.task.ConnectionTaskDispatch;
import com.opencop.core.sdk.business.model.integration.connection.task.PreparedTask;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * The host's connection tasks, as every module that dispatches them stores them, for the Connect
 * instance running each connection to claim.
 */
public interface ConnectionTaskStore {

  /** Whether a task may be stored, given its connection as the host's write guard holds it. */
  @FunctionalInterface
  interface Admission {
    ConnectionWriteAccess access(PreparedTask task, Optional<HeldConnection> connection);
  }

  /** The payload's fields, as the task table keeps them. */
  String encode(Record payload);

  /**
   * Stores the tasks together, in one transaction: the caller's, when it runs one. Each task's
   * connection is held through the host's write guard before its tasks are stored, and only the
   * tasks the admission grants are. A task already pending or running under its kind and dedupe key
   * adds nothing, so storing the same tasks again is safe. Each connection that gained a task wakes
   * the Connect instance running it once the tasks are committed.
   *
   * @return what storing each task did, in order
   */
  List<ConnectionTaskDispatch> storeAll(List<PreparedTask> tasks, Admission admission);

  /** Deletes every task of the connection, pending or running, in the caller's transaction. */
  void deleteAll(UUID sourceId);
}
