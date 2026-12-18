// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.resource;

import com.opencop.core.sdk.business.model.integration.connection.extension.ConnectionRecord;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExpectedRevision;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionException;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionRecords;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** One extension's records on a connection, as a context lends them under its lease. */
final class LeasedRecords implements WritableConnectionRecords {

  private final WritableConnectionRecords records;
  private final Lease lease;

  LeasedRecords(WritableConnectionRecords records, Lease lease) {
    this.records = records;
    this.lease = lease;
  }

  @Override
  public Optional<ConnectionRecord> get(String collection, String key) {
    lease.check();
    return records.get(collection, key);
  }

  @Override
  public List<ConnectionRecord> list(String collection) {
    lease.check();
    return records.list(collection);
  }

  @Override
  public ConnectionRecord put(
      String collection, String key, Map<String, Object> document, ExpectedRevision expected)
      throws ConnectionExtensionException {
    lease.check();
    return records.put(collection, key, document, expected);
  }

  @Override
  public void delete(String collection, String key, ExpectedRevision expected)
      throws ConnectionExtensionException {
    lease.check();
    records.delete(collection, key, expected);
  }
}
