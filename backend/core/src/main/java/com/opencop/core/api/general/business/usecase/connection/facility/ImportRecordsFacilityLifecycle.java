// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.facility;

import com.opencop.core.api.general.business.model.connection.facility.ConnectionFacility;
import com.opencop.core.sdk.ports.gateway.dataimport.SourceImportRecords;
import java.util.UUID;

/**
 * Which objects each of the connection's imports produced. Only its integration acts on its
 * imports, so the records go with the archive and with a move; the objects stay as they are.
 */
public final class ImportRecordsFacilityLifecycle implements ConnectionFacilityLifecycle {

  private final SourceImportRecords importRecords;

  public ImportRecordsFacilityLifecycle(SourceImportRecords importRecords) {
    this.importRecords = importRecords;
  }

  @Override
  public ConnectionFacility facility() {
    return ConnectionFacility.IMPORT_RECORDS;
  }

  @Override
  public void inArchiveTransaction(UUID sourceId) {
    importRecords.forgetSource(sourceId);
  }

  @Override
  public void onIntegrationLeft(UUID sourceId, UUID integrationId) {
    importRecords.forgetSource(sourceId);
  }
}
