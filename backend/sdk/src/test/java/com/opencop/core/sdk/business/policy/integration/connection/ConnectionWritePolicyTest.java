// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.policy.integration.connection;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ConnectionWritePolicyTest {

  private static final UUID WRITER = UUID.fromString("2b6f0c1e-7a3d-4e58-9c1f-0d2e3f4a5b6c");
  private static final UUID OTHER = UUID.fromString("8e1d2c3b-4a5f-4067-8b9a-0c1d2e3f4a5b");

  @Test
  void aLiveConnectionBoundToTheWritersIntegrationTakesTheWrite() {
    assertThat(ConnectionWritePolicy.access(held(false, WRITER), WRITER))
        .isEqualTo(ConnectionWriteAccess.GRANTED);
  }

  @Test
  void aConnectionGoneOrArchivedIsRefusedAsDeleted() {
    var deleted = new ConnectionWriteAccess.Refused(ConnectionRefusal.DELETED);

    assertThat(ConnectionWritePolicy.access(Optional.empty(), WRITER)).isEqualTo(deleted);
    assertThat(ConnectionWritePolicy.access(held(true, WRITER), WRITER)).isEqualTo(deleted);
  }

  @Test
  void aConnectionBoundToAnotherIntegrationOrToNoneIsRefusedAsRebound() {
    var rebound = new ConnectionWriteAccess.Refused(ConnectionRefusal.REBOUND);

    assertThat(ConnectionWritePolicy.access(held(false, OTHER), WRITER)).isEqualTo(rebound);
    assertThat(ConnectionWritePolicy.access(held(false, null), WRITER)).isEqualTo(rebound);
  }

  @Test
  void aWriteOfNoKnownIntegrationNeedsOnlyALiveConnection() {
    var deleted = new ConnectionWriteAccess.Refused(ConnectionRefusal.DELETED);

    assertThat(ConnectionWritePolicy.liveness(held(false, OTHER)))
        .isEqualTo(ConnectionWriteAccess.GRANTED);
    assertThat(ConnectionWritePolicy.liveness(held(true, OTHER))).isEqualTo(deleted);
    assertThat(ConnectionWritePolicy.liveness(Optional.empty())).isEqualTo(deleted);
  }

  private static Optional<HeldConnection> held(boolean archived, UUID integrationId) {
    return Optional.of(new HeldConnection(archived, integrationId));
  }
}
