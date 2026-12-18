// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.postgres;

import com.opencop.api.connect.business.reconciliation.DesiredOwnershipReconciler;
import com.opencop.api.connect.ports.usecase.reconciliation.ReconciliationNudges;
import com.opencop.api.connect.technical.gateway.task.ConnectionTaskExecution;
import com.opencop.core.sdk.model.nudge.ConnectionTaskWakeup;
import com.opencop.core.sdk.model.nudge.SocketReconciliationNudge;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import org.postgresql.PGConnection;
import org.postgresql.PGNotification;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import tools.jackson.databind.ObjectMapper;

/**
 * Dedicated Postgres LISTEN loop for best-effort nudges: socket reconciliation nudges, and
 * connection task wake-ups.
 */
public class PostgresNudgeListener implements SmartLifecycle {

  private static final Logger log = LoggerFactory.getLogger(PostgresNudgeListener.class);
  private static final int NOTIFICATION_POLL_TIMEOUT_MS = 1_000;
  private static final long RECONNECT_BACKOFF_MS = 1_000L;
  private static final long EARLY_RECONCILE_MIN_INTERVAL_MS = 1_000L;
  private static final int LIFECYCLE_PHASE = Integer.MAX_VALUE - 100;

  private final PostgresNudgeListenerConnectionSource connectionSource;
  private final ObjectMapper objectMapper;
  private final DesiredOwnershipReconciler reconciler;
  private final ReconciliationNudges nudges;
  private final ConnectionTaskExecution tasks;
  private final Duration shutdownJoinTimeout;
  private final Clock clock;
  private final AtomicBoolean running = new AtomicBoolean(false);
  private volatile Thread listenerThread;
  private volatile Connection currentConnection;
  // Touched only by the listener thread.
  private long lastEarlyReconcileAtMillis = 0L;
  private boolean nudgePending;

  public PostgresNudgeListener(
      PostgresNudgeListenerConnectionSource connectionSource,
      ObjectMapper objectMapper,
      DesiredOwnershipReconciler reconciler,
      ReconciliationNudges nudges,
      ConnectionTaskExecution tasks,
      Duration shutdownJoinTimeout) {
    this(
        connectionSource,
        objectMapper,
        reconciler,
        nudges,
        tasks,
        shutdownJoinTimeout,
        Clock.systemUTC());
  }

  PostgresNudgeListener(
      PostgresNudgeListenerConnectionSource connectionSource,
      ObjectMapper objectMapper,
      DesiredOwnershipReconciler reconciler,
      ReconciliationNudges nudges,
      ConnectionTaskExecution tasks,
      Duration shutdownJoinTimeout,
      Clock clock) {
    this.connectionSource = connectionSource;
    this.objectMapper = objectMapper;
    this.reconciler = reconciler;
    this.nudges = nudges;
    this.tasks = tasks;
    this.shutdownJoinTimeout =
        shutdownJoinTimeout == null || shutdownJoinTimeout.isNegative()
            ? Duration.ofSeconds(5)
            : shutdownJoinTimeout;
    this.clock = clock;
  }

  @Override
  public void start() {
    if (!running.compareAndSet(false, true)) {
      return;
    }
    var thread = new Thread(this::listenLoop, "PostgresNudgeListener");
    thread.setDaemon(true);
    listenerThread = thread;
    thread.start();
  }

  @Override
  public void stop() {
    running.set(false);
    closeCurrentConnection();
    var thread = listenerThread;
    if (thread != null) {
      thread.interrupt();
    }
  }

  @Override
  public void stop(Runnable callback) {
    try {
      stop();
      joinListenerThread();
    } finally {
      callback.run();
    }
  }

  @Override
  public boolean isRunning() {
    return running.get();
  }

  @Override
  public boolean isAutoStartup() {
    return true;
  }

  @Override
  public int getPhase() {
    return LIFECYCLE_PHASE;
  }

  private void listenLoop() {
    try {
      while (running.get()) {
        try (var connection = connectionSource.getConnection()) {
          currentConnection = connection;
          registerListenAndReconcile(connection);
          var pgConnection = connection.unwrap(PGConnection.class);
          while (running.get()) {
            // this call blocks so we're not burning CPU busy-looping
            var notifications = pgConnection.getNotifications(NOTIFICATION_POLL_TIMEOUT_MS);
            if (notifications != null) {
              for (var notification : notifications) {
                handle(notification);
              }
            }
            reconcileIfNudged();
          }
        } catch (SQLException e) {
          if (running.get()) {
            log.warn(
                "Postgres socket nudge listener disconnected; reconnecting: {}", e.getMessage(), e);
            sleepBeforeReconnect();
          }
        } catch (Exception e) {
          if (running.get()) {
            log.warn("Postgres socket nudge listener failed; reconnecting: {}", e.getMessage(), e);
            sleepBeforeReconnect();
          }
        } finally {
          currentConnection = null;
        }
      }
    } finally {
      // defensive - under normal operation there is exactly one of these running for the life of
      // the app
      currentConnection = null;
      if (Thread.currentThread() == listenerThread) {
        listenerThread = null;
      }
    }
  }

  void registerListenAndReconcile(Connection connection) throws SQLException {
    // JPA note: LISTEN needs this dedicated connection and PGConnection-backed polling loop.
    try (var statement = connection.createStatement()) {
      statement.execute("LISTEN " + SocketReconciliationNudge.CHANNEL);
      statement.execute("LISTEN " + ConnectionTaskWakeup.CHANNEL);
    }
    log.info(
        "Listening for Postgres socket nudges on {} and task wake-ups on {}",
        SocketReconciliationNudge.CHANNEL,
        ConnectionTaskWakeup.CHANNEL);
    reconciler.reconcileOnce();
  }

  /** Routes a notification by its channel: a task wake-up, or a reconciliation nudge. */
  void handle(PGNotification notification) {
    if (ConnectionTaskWakeup.CHANNEL.equals(notification.getName())) {
      wakeTasks(notification.getParameter());
      return;
    }
    handlePayload(notification.getParameter());
  }

  /** A task was stored for the connection named: it runs at once if the connection runs here. */
  private void wakeTasks(String sourceId) {
    try {
      tasks.wake(UUID.fromString(sourceId));
    } catch (IllegalArgumentException _) {
      log.warn("Ignoring a connection task wake-up for a malformed source id: {}", sourceId);
    } catch (RuntimeException e) {
      log.warn(
          "Connection task wake-up for source {} failed; the next sweep claims its tasks: {}",
          sourceId,
          e.getMessage(),
          e);
    }
  }

  void handlePayload(String payload) {
    SocketReconciliationNudge nudge;
    try {
      nudge = objectMapper.readValue(payload, SocketReconciliationNudge.class);
    } catch (Exception e) {
      log.warn("Ignoring malformed socket reconciliation nudge payload: {}", payload, e);
      return;
    }

    if (nudge.version() != SocketReconciliationNudge.CURRENT_VERSION) {
      log.warn("Ignoring socket reconciliation nudge with unsupported version {}", nudge.version());
      return;
    }
    if (!nudges.warrantsReconciliation(nudge)) {
      log.debug("Ignoring socket reconciliation nudge {}: nothing here reads what changed", nudge);
      return;
    }

    nudgePending = true;
    reconcileIfNudged();
  }

  /**
   * Runs one early reconciliation for every nudge received since the last, at most once per
   * interval. A nudge that arrives too soon is kept, not dropped, and run on a later poll once the
   * interval has passed: it may announce a change the last reconciliation read too early to see.
   */
  void reconcileIfNudged() {
    if (!nudgePending || !running.get()) {
      return;
    }

    var now = clock.millis();
    var elapsed = now - lastEarlyReconcileAtMillis;

    if (elapsed < EARLY_RECONCILE_MIN_INTERVAL_MS) {
      log.debug("Deferring socket reconciliation nudge; last early reconcile {}ms ago", elapsed);
      return;
    }

    nudgePending = false;
    lastEarlyReconcileAtMillis = now;

    try {
      // PG NOTIFY is only a wake-up; reconciliation rereads authoritative desired state.
      log.info("Received socket reconciliation nudge; running early reconciliation");
      reconciler.reconcileOnce();
    } catch (Exception e) {
      log.warn(
          "Early desired ownership reconciliation failed after socket reconciliation nudge: {}",
          e.getMessage(),
          e);
    }
  }

  private void closeCurrentConnection() {
    var connection = currentConnection;
    if (connection == null) {
      return;
    }
    try {
      connection.close();
    } catch (SQLException e) {
      log.debug("Failed to close Postgres socket nudge listener connection", e);
    }
  }

  private void joinListenerThread() {
    var thread = listenerThread;
    if (thread == null || thread == Thread.currentThread()) {
      return;
    }
    try {
      thread.join(Math.max(1L, shutdownJoinTimeout.toMillis()));
      if (thread.isAlive()) {
        log.warn("Postgres socket nudge listener did not stop within {}", shutdownJoinTimeout);
      }
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      log.warn("Interrupted while waiting for Postgres socket nudge listener to stop");
    }
  }

  private void sleepBeforeReconnect() {
    try {
      Thread.sleep(RECONNECT_BACKOFF_MS);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }
}
