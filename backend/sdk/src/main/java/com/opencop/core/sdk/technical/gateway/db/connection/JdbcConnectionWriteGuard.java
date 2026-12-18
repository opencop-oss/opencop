// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.connection;

import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.model.integration.connection.WriteScope;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcOperations;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * The write guard over the connection's row: a share lock, which writers take together and which
 * the archive's and the integration move's row lock waits for, and a transaction-scoped advisory
 * lock per write scope.
 */
public final class JdbcConnectionWriteGuard implements ConnectionWriteGuard {

  private static final String HOLD =
      """
      SELECT archived_at IS NOT NULL AS archived, integration_id
        FROM profiles.data_source
       WHERE id = ?
         FOR SHARE
      """;

  // Hash collisions only make two scopes wait for each other.
  private static final String HOLD_SCOPE = "SELECT pg_advisory_xact_lock(hashtextextended(?, 0))";

  private final JdbcOperations jdbc;

  public JdbcConnectionWriteGuard(JdbcOperations jdbc) {
    this.jdbc = jdbc;
  }

  @Override
  public Optional<HeldConnection> hold(UUID sourceId) {
    requireTransaction();
    return jdbc
        .query(
            HOLD,
            (row, _) ->
                new HeldConnection(
                    row.getBoolean("archived"), row.getObject("integration_id", UUID.class)),
            sourceId)
        .stream()
        .findFirst();
  }

  @Override
  public Optional<HeldConnection> hold(UUID sourceId, WriteScope scope) {
    var held = hold(sourceId);
    // pg_advisory_xact_lock returns PostgreSQL void; the one row the SELECT produces is ignored.
    jdbc.queryForList(HOLD_SCOPE, scope.key(sourceId));
    return held;
  }

  /** Without a transaction the locks would end with the statement, before the write. */
  private static void requireTransaction() {
    if (!TransactionSynchronizationManager.isActualTransactionActive()) {
      throw new IllegalStateException(
          "A connection is held for a write in the writer's transaction");
    }
  }
}
