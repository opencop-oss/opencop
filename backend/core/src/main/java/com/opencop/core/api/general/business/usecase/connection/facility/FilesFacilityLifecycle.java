// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.facility;

import com.opencop.core.api.general.business.model.connection.facility.ConnectionFacility;
import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.policy.integration.connection.ConnectionWritePolicy;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.gateway.storage.ConnectionFileStorage;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The files a connection's integration stored. They go once the archive commits, so a failed
 * archive keeps them; on a move, the files of the integration the connection left go once the move
 * commits, unless the connection is bound to that integration again by then and may have stored new
 * ones. The deletion holds the connection through the write guard, so a move back waits for it.
 */
public final class FilesFacilityLifecycle implements ConnectionFacilityLifecycle {

  private static final Logger log = LoggerFactory.getLogger(FilesFacilityLifecycle.class);

  private final ConnectionFileStorage files;
  private final GuardedConnectionWrites guardedWrites;

  public FilesFacilityLifecycle(
      ConnectionFileStorage files, GuardedConnectionWrites guardedWrites) {
    this.files = files;
    this.guardedWrites = guardedWrites;
  }

  @Override
  public ConnectionFacility facility() {
    return ConnectionFacility.FILES;
  }

  @Override
  public void afterArchiveCommitted(UUID sourceId, UUID integrationId) {
    files.deleteAll(sourceId);
  }

  @Override
  public void afterIntegrationLeft(UUID sourceId, UUID integrationId) {
    guardedWrites.holding(
        sourceId,
        held -> {
          if (ConnectionWritePolicy.access(held, integrationId)
              instanceof ConnectionWriteAccess.Granted) {
            log.info(
                "Files of integration {} kept for connection {}: it binds to the integration again",
                integrationId,
                sourceId);
          } else {
            files.deleteAll(sourceId, integrationId);
          }
          return null;
        });
  }
}
