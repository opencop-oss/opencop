// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.connection;

import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.model.integration.connection.WriteScope;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import org.springframework.transaction.support.TransactionTemplate;

/** Holds the connection through the write guard in a transaction that runs the work. */
public class TransactionalGuardedConnectionWrites implements GuardedConnectionWrites {

  private final ConnectionWriteGuard guard;
  private final TransactionTemplate transactions;

  public TransactionalGuardedConnectionWrites(
      ConnectionWriteGuard guard, TransactionTemplate transactions) {
    this.guard = guard;
    this.transactions = transactions;
  }

  @Override
  public <T> T holding(UUID sourceId, Function<Optional<HeldConnection>, T> work) {
    return transactions.execute(_ -> work.apply(guard.hold(sourceId)));
  }

  @Override
  public <T> T holding(
      UUID sourceId, WriteScope scope, Function<Optional<HeldConnection>, T> work) {
    return transactions.execute(_ -> work.apply(guard.hold(sourceId, scope)));
  }
}
