// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.postgres;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import com.opencop.api.connect.business.reconciliation.DesiredOwnershipReconciler;
import com.opencop.api.connect.business.usecase.reconciliation.ReconciliationNudgesUsecase;
import com.opencop.api.connect.ports.usecase.reconciliation.ReconciliationNudges;
import com.opencop.api.connect.technical.gateway.task.ConnectionTaskExecution;
import com.opencop.api.connect.technical.gateway.task.ConnectionTaskTestSupport;
import com.opencop.core.sdk.model.nudge.ConnectionTaskWakeup;
import com.opencop.core.sdk.model.nudge.SocketReconciliationNudge;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Clock;
import java.time.Duration;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.postgresql.PGConnection;
import org.postgresql.PGNotification;
import tools.jackson.databind.ObjectMapper;

class PostgresNudgeListenerTest {

  private static final String READ_EXTENSION = "sync";
  private static final String UNREAD_EXTENSION = "audit";
  private static final ReconciliationNudges NUDGES =
      new ReconciliationNudgesUsecase(Set.of(READ_EXTENSION));

  private ObjectMapper objectMapper;
  private DesiredOwnershipReconciler reconciler;
  private PostgresNudgeListenerConnectionSource connectionSource;
  private PostgresNudgeListener listener;

  @BeforeEach
  void setUp() {
    objectMapper = new ObjectMapper();
    reconciler = mock(DesiredOwnershipReconciler.class);
    connectionSource = mock(PostgresNudgeListenerConnectionSource.class);
    listener =
        new PostgresNudgeListener(
            connectionSource,
            objectMapper,
            reconciler,
            NUDGES,
            ConnectionTaskTestSupport.noTasks(),
            Duration.ofSeconds(5));
  }

  @Test
  void aTaskWakeUpWakesTheTasksOfTheConnectionItNamesWithoutReconciling() {
    var tasks = mock(ConnectionTaskExecution.class);
    var sourceId = UUID.randomUUID();
    listener =
        new PostgresNudgeListener(
            connectionSource, objectMapper, reconciler, NUDGES, tasks, Duration.ofSeconds(5));

    listener.handle(notification(ConnectionTaskWakeup.CHANNEL, sourceId.toString()));
    listener.handle(notification(ConnectionTaskWakeup.CHANNEL, "not-a-source-id"));

    verify(tasks).wake(sourceId);
    verifyNoMoreInteractions(tasks);
    verifyNoInteractions(reconciler);
  }

  private static PGNotification notification(String channel, String parameter) {
    var notification = mock(PGNotification.class);
    when(notification.getName()).thenReturn(channel);
    when(notification.getParameter()).thenReturn(parameter);
    return notification;
  }

  @Test
  void handlePayload_whenValidVersionOnlyNudgeInvokesReconcile() throws Exception {
    try (var running = startRunningListener()) {
      listener.handlePayload(payload());

      verify(reconciler).reconcileOnce();
    }
  }

  @Test
  void handlePayload_whenImmediateDuplicateCoalescesReconcile() throws Exception {
    try (var running = startRunningListener()) {
      listener.handlePayload(payload());
      listener.handlePayload(payload());

      verify(reconciler, times(1)).reconcileOnce();
    }
  }

  @Test
  void handlePayload_whenNudgedAgainTooSoonRunsItOnceTheIntervalHasPassed() throws Exception {
    var clock = mock(Clock.class);
    when(clock.millis()).thenReturn(10_000L, 10_400L, 10_800L, 11_000L);
    listener =
        new PostgresNudgeListener(
            connectionSource,
            objectMapper,
            reconciler,
            NUDGES,
            ConnectionTaskTestSupport.noTasks(),
            Duration.ofSeconds(5),
            clock);
    try (var running = startRunningListener()) {
      listener.handlePayload(payload());
      listener.handlePayload(payload());
      listener.reconcileIfNudged();
      verify(reconciler, times(1)).reconcileOnce();

      listener.reconcileIfNudged();
      listener.reconcileIfNudged();

      verify(reconciler, times(2)).reconcileOnce();
    }
  }

  /** A reconcile reads records only for the extensions on-connect actions read. */
  @Test
  void aRecordsChangeNoOnConnectActionReadsDoesNotReconcile() throws Exception {
    try (var running = startRunningListener()) {
      listener.handlePayload(
          objectMapper.writeValueAsString(
              SocketReconciliationNudge.recordsChanged(UNREAD_EXTENSION)));

      verifyNoInteractions(reconciler);
    }
  }

  @Test
  void aRecordsChangeAnOnConnectActionReadsReconciles() throws Exception {
    try (var running = startRunningListener()) {
      listener.handlePayload(
          objectMapper.writeValueAsString(
              SocketReconciliationNudge.recordsChanged(READ_EXTENSION)));

      verify(reconciler).reconcileOnce();
    }
  }

  @Test
  void handlePayload_whenMalformedIgnoresPayload() {
    listener.handlePayload("{");

    verifyNoInteractions(reconciler);
  }

  @Test
  void handlePayload_whenUnsupportedVersionIgnoresPayload() throws Exception {
    try (var running = startRunningListener()) {
      var payload = objectMapper.writeValueAsString(new SocketReconciliationNudge(99, null));

      listener.handlePayload(payload);

      verifyNoInteractions(reconciler);
    }
  }

  @Test
  void registerListenAndReconcile_registersChannelAndRunsSweep() throws Exception {
    var connection = mock(Connection.class);
    var statement = mock(Statement.class);
    when(connection.createStatement()).thenReturn(statement);

    listener.registerListenAndReconcile(connection);

    verify(statement).execute("LISTEN " + SocketReconciliationNudge.CHANNEL);
    verify(statement).close();
    verify(reconciler).reconcileOnce();
  }

  @Test
  void stopWithCallback_waitsForListenerExitBeforeCallback() throws Exception {
    var connection = mock(Connection.class);
    var statement = mock(Statement.class);
    var pgConnection = mock(PGConnection.class);
    var polling = new CountDownLatch(1);
    var closeCalled = new AtomicBoolean(false);
    var notificationsReturned = new AtomicBoolean(false);
    when(connectionSource.getConnection()).thenReturn(connection);
    when(connection.createStatement()).thenReturn(statement);
    when(connection.unwrap(PGConnection.class)).thenReturn(pgConnection);
    when(pgConnection.getNotifications(1_000))
        .thenAnswer(
            _ -> {
              polling.countDown();
              var deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(1);
              while (!closeCalled.get() && System.nanoTime() < deadline) {
                try {
                  Thread.sleep(10);
                } catch (InterruptedException ignored) {
                  // stop() interrupts the listener; keep waiting for close.
                }
              }
              assertThat(closeCalled).isTrue();
              notificationsReturned.set(true);
              return null;
            });
    doAnswer(
            _ -> {
              closeCalled.set(true);
              return null;
            })
        .when(connection)
        .close();

    listener.start();
    assertThat(polling.await(1, TimeUnit.SECONDS)).isTrue();

    var callbackRanAfterNotificationReturned = new AtomicBoolean(false);
    listener.stop(() -> callbackRanAfterNotificationReturned.set(notificationsReturned.get()));

    assertThat(callbackRanAfterNotificationReturned).isTrue();
  }

  @Test
  void stopWithCallback_whenJoinTimesOutStillRunsCallback() throws Exception {
    var release = new AtomicBoolean(false);
    var borrowStarted = new CountDownLatch(1);
    when(connectionSource.getConnection())
        .thenAnswer(
            _ -> {
              borrowStarted.countDown();
              while (!release.get()) {
                try {
                  Thread.sleep(10);
                } catch (InterruptedException ignored) {
                  // Keep the fake borrow alive until the test releases it.
                }
              }
              throw new SQLException("released");
            });
    var timeoutListener =
        new PostgresNudgeListener(
            connectionSource,
            objectMapper,
            reconciler,
            NUDGES,
            ConnectionTaskTestSupport.noTasks(),
            Duration.ofMillis(10));

    timeoutListener.start();
    assertThat(borrowStarted.await(1, TimeUnit.SECONDS)).isTrue();

    var callbackRan = new AtomicBoolean(false);
    timeoutListener.stop(() -> callbackRan.set(true));
    release.set(true);
    timeoutListener.stop(() -> {});

    assertThat(callbackRan).isTrue();
  }

  private RunningListener startRunningListener() throws Exception {
    var release = new AtomicBoolean(false);
    var borrowStarted = new CountDownLatch(1);
    when(connectionSource.getConnection())
        .thenAnswer(
            _ -> {
              borrowStarted.countDown();
              while (!release.get()) {
                try {
                  Thread.sleep(10);
                } catch (InterruptedException ignored) {
                  // The test releases the fake borrow during cleanup.
                }
              }
              throw new SQLException("released");
            });

    // Keep the listener thread blocked before notification handling. These tests call
    // handlePayload synchronously only to exercise parsing/throttle with running=true.
    listener.start();
    assertThat(borrowStarted.await(1, TimeUnit.SECONDS)).isTrue();
    return new RunningListener(listener, release);
  }

  private String payload() {
    return objectMapper.writeValueAsString(SocketReconciliationNudge.current());
  }

  private record RunningListener(PostgresNudgeListener listener, AtomicBoolean release)
      implements AutoCloseable {
    @Override
    public void close() {
      listener.stop();
      release.set(true);
      listener.stop(() -> {});
    }
  }
}
