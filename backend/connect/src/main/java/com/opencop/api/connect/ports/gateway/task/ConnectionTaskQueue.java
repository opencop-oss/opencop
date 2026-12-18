// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.gateway.task;

import com.opencop.api.connect.business.model.task.ClaimedConnectionTask;
import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * The stored connection tasks, as the Connect instances running their connections claim and finish
 * them. Every change to a claimed task names the instance that claimed it, so an instance whose
 * claim ran out, and whose task another has claimed since, changes nothing.
 */
public interface ConnectionTaskQueue {

  /** Which of these connections have a task due, or one whose claim ran out. */
  Set<UUID> withDueTasks(Set<UUID> sourceIds);

  /**
   * Claims up to {@code limit} of the connection's tasks that are due, or whose claim ran out, for
   * this instance, counting an attempt for each. Only the tasks the connection's integration
   * dispatched, of the kinds given, are claimed: any other waits.
   *
   * @param integrationId the integration the connection runs with here
   * @param kinds the kinds its enabled handlers run
   * @param claimFor how long the claims hold before another instance may take the tasks over
   */
  List<ClaimedConnectionTask> claim(
      UUID sourceId,
      UUID integrationId,
      Set<String> kinds,
      String instanceId,
      int limit,
      Duration claimFor);

  /** Deletes a task this instance finished, or gave up on. */
  void delete(ClaimedConnectionTask task, String instanceId);

  /** Hands a task this instance failed back, due again once {@code delay} has passed. */
  void retry(ClaimedConnectionTask task, String instanceId, Duration delay);

  /**
   * Hands a task this instance did not get to finish back, due now, with its attempt not counted.
   */
  void release(ClaimedConnectionTask task, String instanceId);

  /**
   * Hands back, due now, every task claimed under this instance's name, each with its attempt still
   * counted.
   *
   * @return how many tasks were handed back
   */
  int releaseAll(String instanceId);
}
