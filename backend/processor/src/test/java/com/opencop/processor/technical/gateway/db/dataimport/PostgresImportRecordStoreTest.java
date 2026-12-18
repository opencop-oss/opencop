// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.gateway.db.dataimport;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.processor.business.model.dataimport.ImportKey;
import com.opencop.processor.business.model.dataimport.ImportRecordWrites;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.PreparedStatementCreator;

/** How many statements a batch's writes take, whatever their size. */
class PostgresImportRecordStoreTest {

  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000f01");
  private static final UUID OTHER_SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000f02");
  private static final UUID INTEGRATION = UUID.fromString("00000000-0000-4000-8000-000000000f21");

  private final JdbcTemplate jdbcTemplate = mock(JdbcTemplate.class);
  private final ConnectionWriteGuard guard = mock(ConnectionWriteGuard.class);
  private final PostgresImportRecordStore store =
      new PostgresImportRecordStore(jdbcTemplate, guard);

  @BeforeEach
  void everySourceIsLive() {
    when(guard.hold(any())).thenReturn(Optional.of(new HeldConnection(false, INTEGRATION)));
  }

  @Test
  void everyRowABatchRecordsTakesOneStatement() {
    var writes =
        new ImportRecordWrites(
            Set.of(),
            Map.of(
                key(SOURCE), Set.of("alpha", "bravo", "charlie"),
                key(SOURCE), Set.of("delta"),
                key(OTHER_SOURCE), Set.of("echo")));

    store.recordWrites(Set.of(SOURCE, OTHER_SOURCE), _ -> writes);

    verify(jdbcTemplate, times(1)).update(any(PreparedStatementCreator.class));
    verify(guard).hold(SOURCE);
    verify(guard).hold(OTHER_SOURCE);
  }

  @Test
  void forgettingImportsTakesOneStatementBeforeTheRows() {
    var writes =
        new ImportRecordWrites(
            Set.of(key(SOURCE), key(OTHER_SOURCE)), Map.of(key(SOURCE), Set.of("alpha")));

    store.recordWrites(Set.of(SOURCE, OTHER_SOURCE), _ -> writes);

    verify(jdbcTemplate, times(2)).update(any(PreparedStatementCreator.class));
  }

  @Test
  void aBatchWithNothingToWriteRunsNoStatement() {
    store.recordWrites(Set.of(SOURCE), _ -> new ImportRecordWrites(Set.of(), Map.of()));

    verifyNoInteractions(jdbcTemplate);
  }

  private static ImportKey key(UUID sourceId) {
    return new ImportKey(sourceId, UUID.randomUUID());
  }
}
