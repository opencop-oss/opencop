// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.connector;

import static com.opencop.api.connect.business.support.ConnectorRegistryTestSupport.rawOnly;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;

import com.opencop.api.connect.business.support.RecordingSocketConnectorFactory;
import com.opencop.api.connect.business.support.fake.NoopAccessModeTransitionRecorder;
import com.opencop.api.connect.business.support.fake.NoopIntegrationAvailabilityRecorder;
import com.opencop.api.connect.ports.gateway.socket.connector.ConnectorProvider;
import com.opencop.core.sdk.model.connection.add.TransportKind;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.connection.spec.security.NoSecurity;
import com.opencop.core.sdk.model.connection.spec.transport.TcpConfig;
import com.opencop.core.sdk.model.datasource.AccessMode;
import com.opencop.core.sdk.ports.gateway.api.SourceRuntimeObservationWriter;
import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

class ConnectionManagerRestartTest {

  private static final UUID SOURCE_ID = UUID.fromString("550e8400-e29b-41d4-a716-446655443301");
  private static final ConnectionSpec SPEC =
      new ConnectionSpec(
          new TcpConfig("127.0.0.1", 8087, 3000, 1000, true, null, new NoSecurity()));
  private static final IOException STUCK = new IOException("A write did not finish");

  private final RecordingSocketConnectorFactory connectors = new RecordingSocketConnectorFactory();
  private final ConnectorProvider provider = spy(rawOnly(connectors));
  private final ConnectionManager manager =
      new ConnectionManager(
          provider,
          "connect-restart",
          Duration.ofSeconds(42),
          mock(SourceRuntimeObservationWriter.class),
          NoopAccessModeTransitionRecorder.INSTANCE,
          NoopIntegrationAvailabilityRecorder.INSTANCE);
  private final ConnectorListener lifecycle = mock(ConnectorListener.class);

  /**
   * Closed first, the connection no longer holds back what it was writing even when its lifecycle
   * cannot restart it; reconciliation recovers a connection left closed.
   */
  @Test
  void aRestartClosesTheConnectionBeforeAskingItsLifecycleToStartItAgain() {
    var stopsWhenAsked = new AtomicInteger(-1);
    doAnswer(
            _ -> {
              stopsWhenAsked.set(connectors.latest(SOURCE_ID).stopCount());
              return null;
            })
        .when(lifecycle)
        .onRestartRequested(SOURCE_ID, STUCK);
    manager.ensureStarted(
        new ConnectorCreationContext(SOURCE_ID, SPEC, null, Optional.empty(), List.of()),
        TransportKind.TCP,
        AccessMode.READ_WRITE,
        lifecycle);

    manager.restart(SOURCE_ID, STUCK);

    verify(lifecycle).onRestartRequested(eq(SOURCE_ID), eq(STUCK));
    assertThat(stopsWhenAsked).hasValue(1);
  }

  @Test
  void aConnectionThatDoesNotRunHereIsLeftAlone() {
    manager.restart(SOURCE_ID, STUCK);

    verify(lifecycle, never()).onRestartRequested(any(), any());
  }

  /** A restart keeps what runs for the connection across its connectors, such as its tasks. */
  @Test
  void stoppingToRestartReleasesNothing() {
    start();

    manager.stopToRestart(SOURCE_ID);

    assertThat(connectors.latest(SOURCE_ID).stopCount()).isOne();
    verify(provider, never()).release(SOURCE_ID);
  }

  /** Its tasks may run on though nothing of it is loaded, as after a failed restart. */
  @Test
  void stoppingForGoodReleasesTheConnectionLoadedOrNot() {
    start();
    manager.stopToRestart(SOURCE_ID);

    manager.ensureStopped(SOURCE_ID);

    verify(provider).release(SOURCE_ID);
  }

  @Test
  void markingAConnectionIncompatibleReleasesItLoadedOrNot() {
    start();
    manager.stopToRestart(SOURCE_ID);

    manager.ensureIncompatible(SOURCE_ID, TransportKind.TCP, AccessMode.READ_WRITE);

    verify(provider).release(SOURCE_ID);
  }

  private void start() {
    manager.ensureStarted(
        new ConnectorCreationContext(SOURCE_ID, SPEC, null, Optional.empty(), List.of()),
        TransportKind.TCP,
        AccessMode.READ_WRITE,
        lifecycle);
  }
}
