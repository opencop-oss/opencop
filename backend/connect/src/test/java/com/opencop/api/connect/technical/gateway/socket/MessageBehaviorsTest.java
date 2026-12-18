// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan;
import com.opencop.core.sdk.business.model.integration.connection.settings.NoConnectionSettings;
import com.opencop.core.sdk.testing.integration.connection.behavior.ConnectionBehaviorRegistryFixture;
import com.opencop.core.sdk.testing.integration.connection.behavior.TestConnectionSchema;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubOnConnectBehavior;
import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class MessageBehaviorsTest {

  private static final UUID SOURCE_ID = UUID.fromString("5b2e8c14-7a3d-4f69-a1c0-9d8e7f6a5b43");
  private static final TestConnectionSchema SCHEMA =
      new TestConnectionSchema(
          OnConnectActionTestSupport.INTEGRATION_ID, 1, "Test", "Test integration");
  private static final byte FIRST = 1;
  private static final byte SWAPPED = 2;
  private static final Duration AWAIT = Duration.ofSeconds(2);
  private static final Duration QUIET = Duration.ofMillis(300);

  private final ControllableScheduler scheduler = new ControllableScheduler();
  private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();
  private final RecordingRawSocketConnector raw = new RecordingRawSocketConnector(SOURCE_ID);
  private final MessageBehaviors messages =
      new MessageBehaviors(
          raw, SOURCE_ID, scheduler, executor, (_, _) -> {}, _ -> {}, Clock.systemUTC());

  @AfterEach
  void shutDown() {
    executor.close();
    scheduler.shutdownNow();
  }

  /**
   * A swap landing between a connect and the sending of its on-connect messages retires what that
   * connect started, so only the swapped plan's messages go out, once.
   */
  @Test
  void aSwapLandingBeforeAConnectIsAnnouncedSendsOnlyTheNewPlansMessagesOnce() throws Exception {
    messages.planned(plan(FIRST));
    var connecting = messages.connected();

    messages.planned(plan(SWAPPED));
    messages.connected().announce(true);
    connecting.announce(false);

    assertThat(raw.awaitSentCount(1, AWAIT)).isTrue();
    assertThat(raw.awaitSentCount(2, QUIET)).isFalse();
    assertThat(raw.sentPayloads()).containsExactly(new byte[] {SWAPPED});
  }

  private static ConnectionBehaviorPlan plan(byte marker) {
    return ConnectionBehaviorRegistryFixture.registryFor(
            SCHEMA, new StubOnConnectBehavior(SCHEMA, "announce", (_, _) -> new byte[] {marker}))
        .planFor(SCHEMA, NoConnectionSettings.INSTANCE);
  }
}
