// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.postgres;

import com.opencop.api.connect.business.model.task.ClaimedConnectionTask;
import com.opencop.api.connect.ports.gateway.task.ConnectionTaskQueue;
import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

/**
 * Claims and finishes connection tasks with Postgres's own time, the clock dispatch used too, so no
 * instance's clock decides when a task is due or a claim has run out. A claim skips the rows
 * another instance is claiming at the same moment, so instances never wait on each other. Finding
 * the connections with tasks due looks at neither integration nor kind: a connection whose only due
 * tasks wait for a handler is woken, and claims nothing.
 */
public final class JdbcConnectionTaskQueue implements ConnectionTaskQueue {

  /** A task waiting to be claimed. */
  private static final String PENDING = "PENDING";

  /** A task an instance claimed and runs until its claim runs out. */
  private static final String RUNNING = "RUNNING";

  // The statements' parameters for the two states and the claiming instance.
  private static final String PENDING_PARAMETER = "pending";
  private static final String RUNNING_PARAMETER = "running";
  private static final String INSTANCE_PARAMETER = "instanceId";

  private static final String DUE =
      """
      SELECT DISTINCT source_id
      FROM profiles.connection_task
      WHERE source_id IN (:sourceIds)
        AND ((state = :pending AND next_attempt_at <= now())
             OR (state = :running AND claimed_until < now()))
      """;

  private static final String CLAIM =
      """
      UPDATE profiles.connection_task task
      SET state = :running,
          attempts = task.attempts + 1,
          claimed_by = :instanceId,
          claimed_until = now() + :claimMillis * interval '1 millisecond'
      WHERE task.id IN (
          SELECT due.id
          FROM profiles.connection_task due
          WHERE due.source_id = :sourceId
            AND due.integration_id = :integrationId
            AND due.kind IN (:kinds)
            AND ((due.state = :pending AND due.next_attempt_at <= now())
                 OR (due.state = :running AND due.claimed_until < now()))
          ORDER BY due.next_attempt_at, due.created_at
          LIMIT :limit
          FOR UPDATE SKIP LOCKED)
      RETURNING task.id, task.kind, task.payload::text AS payload, task.attempts
      """;
  private static final String DELETE =
      "DELETE FROM profiles.connection_task WHERE id = :id AND claimed_by = :instanceId";
  private static final String RETRY =
      """
      UPDATE profiles.connection_task
      SET state = :pending,
          claimed_by = NULL,
          claimed_until = NULL,
          next_attempt_at = now() + :delayMillis * interval '1 millisecond'
      WHERE id = :id AND claimed_by = :instanceId
      """;
  private static final String RELEASE =
      """
      UPDATE profiles.connection_task
      SET state = :pending,
          attempts = attempts - 1,
          claimed_by = NULL,
          claimed_until = NULL,
          next_attempt_at = now()
      WHERE id = :id AND claimed_by = :instanceId
      """;
  private static final String RELEASE_ALL =
      """
      UPDATE profiles.connection_task
      SET state = :pending,
          claimed_by = NULL,
          claimed_until = NULL,
          next_attempt_at = now()
      WHERE claimed_by = :instanceId AND state = :running
      """;

  private final NamedParameterJdbcTemplate jdbc;

  public JdbcConnectionTaskQueue(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  @Override
  public Set<UUID> withDueTasks(Set<UUID> sourceIds) {
    if (sourceIds.isEmpty()) {
      return Set.of();
    }
    return Set.copyOf(
        jdbc.queryForList(
            DUE,
            new MapSqlParameterSource()
                .addValue("sourceIds", sourceIds)
                .addValue(PENDING_PARAMETER, PENDING)
                .addValue(RUNNING_PARAMETER, RUNNING),
            UUID.class));
  }

  @Override
  public List<ClaimedConnectionTask> claim(
      UUID sourceId,
      UUID integrationId,
      Set<String> kinds,
      String instanceId,
      int limit,
      Duration claimFor) {
    // A binding whose plan enables no handler claims nothing, and Postgres takes no empty IN list.
    if (limit <= 0 || kinds.isEmpty()) {
      return List.of();
    }
    return jdbc.query(
        CLAIM,
        new MapSqlParameterSource()
            .addValue("sourceId", sourceId)
            .addValue("integrationId", integrationId)
            .addValue("kinds", kinds)
            .addValue(INSTANCE_PARAMETER, instanceId)
            .addValue("limit", limit)
            .addValue("claimMillis", claimFor.toMillis())
            .addValue(PENDING_PARAMETER, PENDING)
            .addValue(RUNNING_PARAMETER, RUNNING),
        (row, _) ->
            new ClaimedConnectionTask(
                row.getObject("id", UUID.class),
                sourceId,
                row.getString("kind"),
                row.getString("payload"),
                row.getInt("attempts")));
  }

  @Override
  public void delete(ClaimedConnectionTask task, String instanceId) {
    jdbc.update(DELETE, claimOf(task, instanceId));
  }

  @Override
  public void retry(ClaimedConnectionTask task, String instanceId, Duration delay) {
    jdbc.update(RETRY, claimOf(task, instanceId).addValue("delayMillis", delay.toMillis()));
  }

  @Override
  public void release(ClaimedConnectionTask task, String instanceId) {
    jdbc.update(RELEASE, claimOf(task, instanceId));
  }

  @Override
  public int releaseAll(String instanceId) {
    return jdbc.update(
        RELEASE_ALL,
        new MapSqlParameterSource()
            .addValue(INSTANCE_PARAMETER, instanceId)
            .addValue(PENDING_PARAMETER, PENDING)
            .addValue(RUNNING_PARAMETER, RUNNING));
  }

  private static MapSqlParameterSource claimOf(ClaimedConnectionTask task, String instanceId) {
    return new MapSqlParameterSource()
        .addValue("id", task.id())
        .addValue(INSTANCE_PARAMETER, instanceId)
        .addValue(PENDING_PARAMETER, PENDING);
  }
}
