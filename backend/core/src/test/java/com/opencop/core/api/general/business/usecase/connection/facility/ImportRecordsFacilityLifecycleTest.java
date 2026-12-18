// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.facility;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.opencop.core.sdk.ports.gateway.dataimport.SourceImportRecords;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ImportRecordsFacilityLifecycleTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000e01");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-000000000e02");

  private final SourceImportRecords importRecords = mock(SourceImportRecords.class);
  private final ImportRecordsFacilityLifecycle lifecycle =
      new ImportRecordsFacilityLifecycle(importRecords);

  @Test
  void archivingTheConnectionForgetsEveryImportOfIt() {
    lifecycle.inArchiveTransaction(SOURCE_ID);

    verify(importRecords).forgetSource(SOURCE_ID);
  }

  /** Only the integration acts on its imports, so leaving it forgets them all. */
  @Test
  void leavingTheIntegrationForgetsEveryImportOfIt() {
    lifecycle.onIntegrationLeft(SOURCE_ID, INTEGRATION_ID);

    verify(importRecords).forgetSource(SOURCE_ID);
  }
}
