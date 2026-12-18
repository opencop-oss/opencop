// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.usecase.integration.connection.extension;

import com.opencop.core.sdk.business.model.integration.connection.extension.ConnectionRecord;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExpectedRevision;
import com.opencop.core.sdk.business.model.integration.connection.extension.RecordLimits;
import com.opencop.core.sdk.business.model.integration.connection.extension.RecordScope;
import com.opencop.core.sdk.business.policy.integration.connection.extension.ConnectionRecordPolicy;
import com.opencop.core.sdk.business.usecase.integration.connection.ConfinedWrites;
import com.opencop.core.sdk.ports.gateway.record.ConnectionRecordGateway;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionException;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionRecords;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * One extension's records on one connection, as its operations and its connection's tasks read and
 * write them. Every call is confined to the scope the host bound, so an extension cannot name
 * another connection's or extension's records. Writes run one at a time on the connection, holding
 * it through the host's write guard, within the deployment's limits, and the host is told once each
 * has run.
 */
public final class ConnectionRecordStoreUsecase implements WritableConnectionRecords {

  private static final String COLLECTION = "collection";
  private static final String KEY = "key";

  private final RecordScope scope;
  private final UUID writer;
  private final ConnectionRecordGateway records;
  private final ConfinedWrites confined;
  private final RecordLimits limits;
  private final Runnable afterWrite;

  /**
   * @param writer the user writing, or null for a write the host makes for no user
   * @param afterWrite what the host does once a write has run, such as telling Connect
   */
  ConnectionRecordStoreUsecase(
      RecordScope scope,
      UUID writer,
      ConnectionRecordGateway records,
      ConfinedWrites confined,
      RecordLimits limits,
      Runnable afterWrite) {
    this.scope = Objects.requireNonNull(scope, "scope");
    this.writer = writer;
    this.records = Objects.requireNonNull(records, "records");
    this.confined = Objects.requireNonNull(confined, "confined");
    this.limits = Objects.requireNonNull(limits, "limits");
    this.afterWrite = Objects.requireNonNull(afterWrite, "afterWrite");
  }

  @Override
  public Optional<ConnectionRecord> get(String collection, String key) {
    return records.find(
        scope,
        ConnectionRecordPolicy.requireName(collection, COLLECTION),
        ConnectionRecordPolicy.requireName(key, KEY));
  }

  @Override
  public List<ConnectionRecord> list(String collection) {
    return records.list(scope, ConnectionRecordPolicy.requireName(collection, COLLECTION));
  }

  @Override
  public ConnectionRecord put(
      String collection, String key, Map<String, Object> document, ExpectedRevision expected)
      throws ConnectionExtensionException {
    ConnectionRecordPolicy.requireName(collection, COLLECTION);
    ConnectionRecordPolicy.requireName(key, KEY);
    Objects.requireNonNull(document, "document");
    Objects.requireNonNull(expected, "expected");
    return confined.holding(
        () -> {
          var current = records.find(scope, collection, key);
          var revision = ConnectionRecordPolicy.nextRevision(current, expected);
          var isNew = current.isEmpty();
          ConnectionRecordPolicy.assertWithinLimits(
              records.storedSize(document), isNew, isNew ? records.count(scope) : 0, limits);
          var saved = records.save(scope, collection, key, document, revision, writer);
          afterWrite.run();
          return saved;
        });
  }

  @Override
  public void delete(String collection, String key, ExpectedRevision expected)
      throws ConnectionExtensionException {
    ConnectionRecordPolicy.requireName(collection, COLLECTION);
    ConnectionRecordPolicy.requireName(key, KEY);
    Objects.requireNonNull(expected, "expected");
    confined.holding(
        () -> {
          if (ConnectionRecordPolicy.isDeletable(records.find(scope, collection, key), expected)) {
            records.delete(scope, collection, key);
            afterWrite.run();
          }
          return null;
        });
  }
}
