// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.usecase.integration.connection.extension;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.WriteScope;
import com.opencop.core.sdk.business.model.integration.connection.extension.RecordLimits;
import com.opencop.core.sdk.business.model.integration.connection.extension.RecordScope;
import com.opencop.core.sdk.business.usecase.integration.connection.ConfinedWrites;
import com.opencop.core.sdk.model.nudge.SocketReconciliationNudge;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.gateway.connection.NudgePublisher;
import com.opencop.core.sdk.ports.gateway.record.ConnectionRecordGateway;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionRecords;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;

/**
 * The records extensions keep on connections, as every host writer lends them: Core's extension
 * operations and Connect's tasks write them within the same limits, revisions and refusals. Each
 * write tells Connect which extension's records changed, joining the write's transaction so Connect
 * hears of it once the write commits; Connect reconciles only for the records an on-connect action
 * reads.
 */
public final class ConnectionRecordStores {

  private final ConnectionRecordGateway records;
  private final GuardedConnectionWrites writes;
  private final RecordLimits limits;
  private final NudgePublisher nudges;

  public ConnectionRecordStores(
      ConnectionRecordGateway records,
      GuardedConnectionWrites writes,
      RecordLimits limits,
      NudgePublisher nudges) {
    this.records = Objects.requireNonNull(records, "records");
    this.writes = Objects.requireNonNull(writes, "writes");
    this.limits = Objects.requireNonNull(limits, "limits");
    this.nudges = Objects.requireNonNull(nudges, "nudges");
  }

  /**
   * One extension's records on one connection, written for the scope's integration.
   *
   * @param writer the user writing, or null for a write the host makes for no user
   * @param refusal how the caller answers a write the host refused
   */
  public WritableConnectionRecords forScope(
      RecordScope scope, UUID writer, Function<ConnectionRefusal, RuntimeException> refusal) {
    return new ConnectionRecordStoreUsecase(
        scope,
        writer,
        records,
        new ConfinedWrites(
            writes,
            scope.sourceId(),
            scope.integrationId(),
            WriteScope.records(scope.extensionId()),
            refusal),
        limits,
        () -> nudges.publish(SocketReconciliationNudge.recordsChanged(scope.extensionId())));
  }
}
