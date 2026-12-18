// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** One set of rules for every attachment a capability reports, a URL or a file. */
class ReportedAttachmentRulesTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-0000000000b1");
  private static final int MAX_PER_EVENT = 20;

  private final ConnectionWriteGuard guard = mock(ConnectionWriteGuard.class);
  private final ReportedAttachmentRules rules = new ReportedAttachmentRules(guard, MAX_PER_EVENT);

  @Test
  void aSourceLiveAndBoundToTheReporterAttachesWhatItReports() {
    when(guard.hold(SOURCE_ID)).thenReturn(Optional.of(new HeldConnection(false, INTEGRATION_ID)));

    assertThat(rules.admits(SOURCE_ID, INTEGRATION_ID, "files")).isTrue();
  }

  @Test
  void aSourceGoneOrBoundToAnotherIntegrationAttachesNothing() {
    when(guard.hold(SOURCE_ID)).thenReturn(Optional.empty());
    assertThat(rules.admits(SOURCE_ID, INTEGRATION_ID, "files")).isFalse();

    when(guard.hold(SOURCE_ID))
        .thenReturn(Optional.of(new HeldConnection(false, UUID.randomUUID())));
    assertThat(rules.admits(SOURCE_ID, INTEGRATION_ID, "URLs")).isFalse();
  }

  /** The limit Core applies to operators: an event at it takes no more. */
  @Test
  void anEventTakesAttachmentsUpToTheLimit() {
    assertThat(rules.hasRoom(SOURCE_ID, "marker-1", MAX_PER_EVENT - 1)).isTrue();
    assertThat(rules.hasRoom(SOURCE_ID, "marker-1", MAX_PER_EVENT)).isFalse();
  }
}
