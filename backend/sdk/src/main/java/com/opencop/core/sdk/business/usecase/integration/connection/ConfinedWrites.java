// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.usecase.integration.connection;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.model.integration.connection.WriteScope;
import com.opencop.core.sdk.business.policy.integration.connection.ConnectionWritePolicy;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionException;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;

/**
 * An extension's writes to one scope of its connection's data, each run in a transaction of its own
 * holding the connection and the scope through the host's write guard, so writes to the scope run
 * one at a time: what a write checks before it writes cannot change meanwhile. A write is refused
 * once the connection is deleted or bound to another integration than the extension's, so nothing
 * is written for an integration it left.
 */
public final class ConfinedWrites {

  /** A write run holding the connection; its checked failure is the extension's to handle. */
  @FunctionalInterface
  public interface Write<T> {
    T run() throws ConnectionExtensionException;
  }

  private final GuardedConnectionWrites writes;
  private final UUID sourceId;
  private final UUID integrationId;
  private final WriteScope scope;
  private final Function<ConnectionRefusal, RuntimeException> refusal;

  /**
   * @param integrationId the integration whose extension writes
   * @param refusal how the caller answers a write the host refused
   */
  public ConfinedWrites(
      GuardedConnectionWrites writes,
      UUID sourceId,
      UUID integrationId,
      WriteScope scope,
      Function<ConnectionRefusal, RuntimeException> refusal) {
    this.writes = Objects.requireNonNull(writes, "writes");
    this.sourceId = Objects.requireNonNull(sourceId, "sourceId");
    this.integrationId = Objects.requireNonNull(integrationId, "integrationId");
    this.scope = Objects.requireNonNull(scope, "scope");
    this.refusal = Objects.requireNonNull(refusal, "refusal");
  }

  /** Runs the write holding the connection; a refused write, or one that throws, rolls back. */
  public <T> T holding(Write<T> write) throws ConnectionExtensionException {
    try {
      return writes.holding(
          sourceId,
          scope,
          held -> {
            if (ConnectionWritePolicy.access(held, integrationId)
                instanceof ConnectionWriteAccess.Refused(var reason)) {
              throw refusal.apply(reason);
            }
            try {
              return write.run();
            } catch (ConnectionExtensionException refused) {
              throw new RefusedWrite(refused);
            }
          });
    } catch (RefusedWrite refused) {
      throw refused.refusal;
    }
  }

  /** Carries a write's checked failure out of the transaction, rolling it back. */
  private static final class RefusedWrite extends RuntimeException {

    private final transient ConnectionExtensionException refusal;

    private RefusedWrite(ConnectionExtensionException refusal) {
      super(refusal);
      this.refusal = refusal;
    }
  }
}
