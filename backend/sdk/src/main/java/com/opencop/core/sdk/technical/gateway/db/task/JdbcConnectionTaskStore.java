// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.task;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.model.integration.connection.task.ConnectionTaskDispatch;
import com.opencop.core.sdk.business.model.integration.connection.task.PreparedTask;
import com.opencop.core.sdk.model.nudge.ConnectionTaskWakeup;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.gateway.connection.task.ConnectionTaskStore;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Writes connection tasks with Postgres's own time, which every Connect instance claims against,
 * and at most one per kind and dedupe key while it is pending or running. The wake-up is a NOTIFY
 * in the storing transaction, which Postgres delivers only once the tasks are committed and
 * claimable.
 */
public final class JdbcConnectionTaskStore implements ConnectionTaskStore {

  private static final String INSERT =
      """
      INSERT INTO profiles.connection_task
          (id, source_id, integration_id, kind, dedupe_key, payload, next_attempt_at, created_at)
      VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb), now(), now())
      ON CONFLICT (source_id, kind, dedupe_key) DO NOTHING
      """;
  private static final String WAKE = "SELECT pg_notify(?, ?)";
  private static final String DELETE_ALL =
      "DELETE FROM profiles.connection_task WHERE source_id = ?";

  private final JdbcTemplate jdbc;
  private final ConnectionWriteGuard guard;
  private final ConnectionTaskPayloads payloads;
  private final TransactionTemplate transactions;

  /**
   * @param guard holds each connection tasks are stored for, as every host writer does
   * @param transactions runs the storing transaction, or joins the caller's
   */
  public JdbcConnectionTaskStore(
      JdbcTemplate jdbc,
      ConnectionWriteGuard guard,
      ConnectionTaskPayloads payloads,
      TransactionTemplate transactions) {
    this.jdbc = jdbc;
    this.guard = guard;
    this.payloads = payloads;
    this.transactions = transactions;
  }

  @Override
  public String encode(Record payload) {
    return payloads.encode(payload);
  }

  @Override
  public List<ConnectionTaskDispatch> storeAll(List<PreparedTask> tasks, Admission admission) {
    return transactions.execute(_ -> store(tasks, admission));
  }

  private List<ConnectionTaskDispatch> store(List<PreparedTask> tasks, Admission admission) {
    var held = new HashMap<UUID, Optional<HeldConnection>>();
    var outcomes = new ArrayList<ConnectionTaskDispatch>(tasks.size());
    var woken = new LinkedHashSet<UUID>();
    for (var task : tasks) {
      var connection = held.computeIfAbsent(task.sourceId(), guard::hold);
      var outcome = store(task, admission.access(task, connection));
      if (outcome instanceof ConnectionTaskDispatch.Dispatched) {
        woken.add(task.sourceId());
      }
      outcomes.add(outcome);
    }
    woken.forEach(this::wake);
    return outcomes;
  }

  private ConnectionTaskDispatch store(PreparedTask task, ConnectionWriteAccess access) {
    if (access instanceof ConnectionWriteAccess.Refused(var reason)) {
      return new ConnectionTaskDispatch.Refused(reason);
    }
    var inserted =
        jdbc.update(
            INSERT,
            UUID.randomUUID(),
            task.sourceId(),
            task.integrationId(),
            task.kind(),
            task.dedupeKey(),
            task.encodedPayload());
    return inserted > 0
        ? ConnectionTaskDispatch.DISPATCHED
        : ConnectionTaskDispatch.ALREADY_PENDING;
  }

  /** Wakes the Connect instance running the source, once the storing transaction commits. */
  private void wake(UUID sourceId) {
    // pg_notify returns PostgreSQL void; the one row the SELECT produces is ignored.
    jdbc.queryForList(WAKE, ConnectionTaskWakeup.CHANNEL, sourceId.toString());
  }

  @Override
  public void deleteAll(UUID sourceId) {
    jdbc.update(DELETE_ALL, sourceId);
  }
}
