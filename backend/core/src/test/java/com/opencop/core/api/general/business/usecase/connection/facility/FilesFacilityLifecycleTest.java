// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.facility;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.gateway.storage.ConnectionFileStorage;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class FilesFacilityLifecycleTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000001");
  private static final UUID LEFT_INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-000000000011");

  private final ConnectionFileStorage files = mock(ConnectionFileStorage.class);
  private final GuardedConnectionWrites writes = mock(GuardedConnectionWrites.class);
  private final FilesFacilityLifecycle lifecycle = new FilesFacilityLifecycle(files, writes);
  private Optional<HeldConnection> held = Optional.empty();

  @BeforeEach
  void theGuardHoldsTheConnectionAsTheTestSays() {
    when(writes.holding(any(), any()))
        .thenAnswer(
            invocation ->
                invocation.<Function<Optional<HeldConnection>, Object>>getArgument(1).apply(held));
  }

  @Test
  void theFilesOfTheIntegrationTheConnectionLeftGo() {
    held = Optional.of(new HeldConnection(false, UUID.randomUUID()));

    lifecycle.afterIntegrationLeft(SOURCE_ID, LEFT_INTEGRATION_ID);

    verify(files).deleteAll(SOURCE_ID, LEFT_INTEGRATION_ID);
  }

  /** It came back before the move's files went, and may have stored new ones since. */
  @Test
  void aConnectionBoundToTheIntegrationAgainKeepsItsFiles() {
    held = Optional.of(new HeldConnection(false, LEFT_INTEGRATION_ID));

    lifecycle.afterIntegrationLeft(SOURCE_ID, LEFT_INTEGRATION_ID);

    verify(files, never()).deleteAll(any(), any());
  }

  @Test
  void aDeletedConnectionLosesEveryIntegrationsFiles() {
    lifecycle.afterArchiveCommitted(SOURCE_ID, LEFT_INTEGRATION_ID);

    verify(files).deleteAll(SOURCE_ID);
  }
}
