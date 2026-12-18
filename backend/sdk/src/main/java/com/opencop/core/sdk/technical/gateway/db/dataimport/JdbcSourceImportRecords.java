// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.dataimport;

import com.opencop.core.sdk.ports.gateway.dataimport.SourceImportRecords;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcOperations;

/**
 * A source's import records in {@code geo.import_object}, one row per object an import produced.
 */
public final class JdbcSourceImportRecords implements SourceImportRecords {

  private static final String FORGET_SOURCE = "DELETE FROM geo.import_object WHERE source_id = ?";

  private final JdbcOperations jdbc;

  public JdbcSourceImportRecords(JdbcOperations jdbc) {
    this.jdbc = jdbc;
  }

  @Override
  public void forgetSource(UUID sourceId) {
    jdbc.update(FORGET_SOURCE, sourceId);
  }
}
