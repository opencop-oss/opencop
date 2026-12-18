// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.extension;

import com.opencop.core.sdk.ports.integration.connection.behavior.task.TaskKind;

/**
 * Asks for work on the connection the caller was given this for, and only that connection: a
 * connection task, which the Connect instance running the connection carries out with the
 * integration's task handler of its kind. The task is stored before this returns, so it survives
 * restarts, and runs once that instance claims it while the connection is connected.
 */
public interface ConnectionTasks {

  int MAX_DEDUPE_KEY_LENGTH = 200;
  int MAX_PAYLOAD_BYTES = 16 * 1024;

  /**
   * Stores a task for the connection, unless one of the same kind and dedupe key is already pending
   * or running there.
   *
   * @param kind a kind the caller's integration declares
   * @param payload what the handler needs, at most {@value #MAX_PAYLOAD_BYTES} bytes once encoded
   * @throws IllegalArgumentException when the payload breaks the host's limits; nothing is stored
   * @throws RuntimeException the host's refusal, once the connection is deleted or bound to another
   *     integration; nothing is stored
   */
  <P extends Record> void dispatch(TaskKind<P> kind, P payload);
}
