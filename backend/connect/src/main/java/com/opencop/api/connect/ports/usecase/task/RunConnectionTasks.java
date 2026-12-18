// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.usecase.task;

import com.opencop.api.connect.business.model.task.ClaimedConnectionTask;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** Claims and carries out the connection tasks of the connections this instance runs. */
public interface RunConnectionTasks {

  /** Which of these connections have a task due, or one whose claim ran out. */
  Set<UUID> withDueTasks(Set<UUID> sourceIds);

  /**
   * Claims up to {@code limit} of the connection's tasks that are due, or whose claim ran out, of
   * its integration and of the kinds given; any other waits.
   *
   * @param integrationId the integration the connection runs with here
   * @param kinds the kinds its enabled handlers run
   */
  List<ClaimedConnectionTask> claim(
      UUID sourceId, UUID integrationId, Set<String> kinds, int limit);

  /**
   * Attempts the task, or gives it up after its last attempt, and settles it: deleted once done or
   * given up, retried after its backoff, or handed back when abandoned.
   */
  void carryOut(ClaimedConnectionTask task, TaskHandlerCalls calls);

  /**
   * Hands back the tasks this instance's name still holds from an earlier run of it that ended
   * without handing them back, such as one killed: no run of this instance runs them any more, and
   * their claims would hold them for the length of an attempt and a give-up. Done once, before this
   * run claims anything. Each keeps its attempt counted, so a task that ends its instance every
   * time is given up after its last attempt.
   */
  void handBackEarlierClaims();

  /**
   * Deletes a claimed task its handler cannot run, such as one whose payload cannot be read as its
   * kind's record.
   *
   * @param reason why, for the log
   */
  void drop(ClaimedConnectionTask task, String reason);
}
