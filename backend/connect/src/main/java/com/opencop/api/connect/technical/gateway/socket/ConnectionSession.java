// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.socket;

import com.opencop.api.connect.business.connector.ConnectorCreationContext;
import com.opencop.api.connect.business.connector.ConnectorListener;
import com.opencop.api.connect.business.connector.ExtensionRecord;
import com.opencop.api.connect.ports.gateway.socket.connector.SocketConnector;
import com.opencop.api.connect.technical.gateway.resource.ConnectionResources;
import com.opencop.api.connect.technical.gateway.socket.CloseReason.Ended;
import com.opencop.api.connect.technical.gateway.socket.CloseReason.Failed;
import com.opencop.api.connect.technical.gateway.socket.CloseReason.IdleTimeout;
import com.opencop.api.connect.technical.gateway.socket.CloseReason.Stopped;
import com.opencop.api.connect.technical.gateway.socket.SessionObserver.Announcement;
import com.opencop.api.connect.technical.gateway.socket.SessionPhase.Closed;
import com.opencop.api.connect.technical.gateway.socket.SessionPhase.Connected;
import com.opencop.api.connect.technical.gateway.socket.SessionPhase.Idle;
import com.opencop.api.connect.technical.gateway.task.ConnectionTaskLanes;
import com.opencop.core.sdk.business.model.integration.connection.behavior.ConnectionBehaviorPlan;
import com.opencop.core.sdk.ports.gateway.socket.ConnectorState;
import java.io.IOException;
import java.time.Clock;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * One connection's session on this instance: its socket, run on its integration's behavior plan.
 * Its message behaviors, its on-connect actions and its task lane follow the session's phase, as
 * {@link SessionObserver observers}: they start when it connects and stop when it closes, and every
 * way it ends, stopped, dropped, failed or gone idle, goes through one {@link #close close}.
 *
 * <p>The plan can be swapped while the session runs: its behaviors change, its socket does not.
 */
final class ConnectionSession implements SocketConnector, ConnectorListener {

  private static final Logger log = LoggerFactory.getLogger(ConnectionSession.class);

  /** The listener callback a failure is reported through, as its failures name it. */
  private static final String ON_ERROR = "onError";

  private final SocketConnector raw;
  private final UUID sourceId;
  private final ConnectionPlans plans;
  private final OnConnectActionLane actions;
  private final MessageBehaviors messages;
  // Started in this order and stopped in the reverse; the on-connect messages, which wait on the
  // peer, are announced last.
  private final List<SessionObserver> observers;
  private final CopyOnWriteArrayList<ConnectorListener> listeners = new CopyOnWriteArrayList<>();
  private final Object lock = new Object();

  // Guarded by the lock.
  private SessionPhase phase = new Idle();
  private Object effectiveSettings;

  /**
   * @param plans resolves the connection's settings and compiles its plan when they change
   * @param effectiveSettings the effective settings the plan was compiled from
   */
  ConnectionSession(
      SocketConnector raw,
      ConnectionResources resources,
      ConnectionPlans plans,
      ConnectionBehaviorPlan plan,
      Object effectiveSettings,
      OnConnectActionLane actions,
      ConnectionTaskLanes taskLanes,
      ScheduledThreadPoolExecutor scheduler,
      ExecutorService behaviorExecutor,
      Clock clock) {
    this.raw = Objects.requireNonNull(raw, "raw");
    this.sourceId = resources.sourceId();
    this.plans = Objects.requireNonNull(plans, "plans");
    this.actions = Objects.requireNonNull(actions, "actions");
    this.messages =
        new MessageBehaviors(
            raw,
            sourceId,
            scheduler,
            behaviorExecutor,
            (behavior, error) -> close(new Failed(behavior, error)),
            cause -> close(new IdleTimeout(cause)),
            clock);
    this.observers = List.of(actions, new TaskLaneBinder(taskLanes, resources), messages);
    synchronized (lock) {
      plan(Objects.requireNonNull(plan, "plan"), effectiveSettings);
    }
    raw.addListener(this);
  }

  /**
   * Brings the session's behavior in line with the connection, keeping its socket open: changed
   * extension records run its on-connect actions again, and changed effective settings swap its
   * plan. Overrides that no longer resolve leave the current plan in place.
   */
  @Override
  public boolean applyBehavior(ConnectorCreationContext context) {
    if (context.integration() == null) {
      return false;
    }
    var resolved = plans.settings(context);
    if (resolved.isEmpty() || resolved.get().equals(effectiveSettings())) {
      return followRecords(context.records());
    }
    // One step, so the actions run once, on the new plan and for the new records together.
    var settings = resolved.orElseThrow();
    return applyPlan(plans.planFor(context, settings), settings, context.records());
  }

  /** Returns the effective settings the current plan was compiled from. */
  Object effectiveSettings() {
    synchronized (lock) {
      return effectiveSettings;
    }
  }

  /**
   * Takes the connection's current extension records for its on-connect actions. When they changed
   * and the session is connected, the actions run again at once in the background, so the upstream
   * system follows the change; the plan and its on-connect messages are left alone.
   *
   * @return whether the records changed; false too once the session has closed
   */
  boolean followRecords(List<ExtensionRecord> records) {
    synchronized (lock) {
      if (phase instanceof Closed || !actions.follow(records)) {
        return false;
      }
      if (phase instanceof Connected) {
        actions.run();
      }
      return true;
    }
  }

  /**
   * Replaces the running plan with one compiled from new effective settings, keeping the socket
   * open. Recurring delays and the receive-idle window restart from the swap. When the session is
   * connected, the new on-connect messages and actions start at once in the background, so a
   * changed presence is announced and the upstream system brought in line without waiting for the
   * next connect; this returns without waiting for either. The actions take the given records from
   * the same step, so they run once, on the new plan and for those records.
   *
   * @return false once the session has closed, in which case nothing changes
   */
  boolean applyPlan(
      ConnectionBehaviorPlan plan, Object effectiveSettings, List<ExtensionRecord> records) {
    List<Announcement> started;
    synchronized (lock) {
      if (phase instanceof Closed) {
        return false;
      }
      actions.follow(records);
      plan(plan, effectiveSettings);
      started = phase instanceof Connected ? startObservers() : List.of();
    }
    // The caller is the reconciler, so the announcement runs in the background: a slow peer must
    // not stall reconciliation, and a fatal behavior closes this session without escaping.
    started.forEach(announcement -> announcement.announce(true));
    return true;
  }

  @Override
  public UUID id() {
    return raw.id();
  }

  @Override
  public ConnectorState state() {
    synchronized (lock) {
      if (phase instanceof Closed closed && !closed.awaitsReport()) {
        return closed.reported();
      }
    }
    return raw.state();
  }

  @Override
  public void start() {
    raw.start();
  }

  @Override
  public boolean stop() {
    close(new Stopped());
    return raw.stop();
  }

  @Override
  public void send(byte[] data) throws IOException {
    raw.send(data);
  }

  @Override
  public void addListener(ConnectorListener listener) {
    listeners.add(Objects.requireNonNull(listener, "listener"));
  }

  @Override
  public void removeListener(ConnectorListener listener) {
    listeners.remove(listener);
  }

  @Override
  public void onStateChange(UUID eventSourceId, ConnectorState state) {
    if (state == ConnectorState.CONNECTED) {
      // The listeners hear it even once the session closed, though nothing starts then.
      notifyStateChange(eventSourceId, state);
      connect().forEach(announcement -> announcement.announce(false));
      return;
    }
    if (!isTerminal(state)) {
      notifyStateChange(eventSourceId, state);
      return;
    }
    if (!close(new Ended(state)) && reportsAfterStop(state)) {
      notifyStateChange(eventSourceId, state);
    }
  }

  @Override
  public void onMessage(UUID eventSourceId, byte[] data) {
    messages.recordReceiveActivity();
    notifyListeners(listener -> listener.onMessage(eventSourceId, data), "onMessage");
  }

  @Override
  public void onError(UUID eventSourceId, Throwable error) {
    notifyListeners(listener -> listener.onError(eventSourceId, error), ON_ERROR);
  }

  @Override
  public void onRestartRequested(UUID eventSourceId, Throwable reason) {
    notifyListeners(
        listener -> listener.onRestartRequested(eventSourceId, reason), "onRestartRequested");
  }

  /** Under the lock: the plan, and the settings it was compiled from, the session runs on. */
  private void plan(ConnectionBehaviorPlan plan, Object effectiveSettings) {
    this.effectiveSettings = Objects.requireNonNull(effectiveSettings, "effectiveSettings");
    observers.forEach(observer -> observer.planned(plan));
  }

  /**
   * The socket connected: what runs on the plan starts, unless the session already closed.
   *
   * @return what to announce for what started
   */
  private List<Announcement> connect() {
    synchronized (lock) {
      if (phase instanceof Closed) {
        return List.of();
      }
      phase = new Connected();
      return startObservers();
    }
  }

  /** Under the lock: starts what runs on the plan, handing back what to announce for it. */
  private List<Announcement> startObservers() {
    return observers.stream().map(SessionObserver::connected).toList();
  }

  /**
   * Closes the session, the one way it ends: once closed, nothing of it runs again. What ran on its
   * plan stops first, then the reason's own ending follows: its socket closed, and the close
   * reported.
   *
   * @return whether this call closed it, rather than an earlier one
   */
  private boolean close(CloseReason reason) {
    synchronized (lock) {
      if (phase instanceof Closed) {
        return false;
      }
      phase = new Closed(reason.reports());
    }
    observers.reversed().forEach(SessionObserver::closed);
    switch (reason) {
      case Stopped _ -> {
        // The caller closes the socket, which reports how it ended.
      }
      case Ended(var state) -> notifyStateChange(sourceId, state);
      case Failed(var behavior, var error) -> fail(behavior, error);
      case IdleTimeout(var cause) -> reconnect(cause);
    }
    return true;
  }

  /**
   * After an explicit stop, takes the state its socket reports as the one the session reports.
   *
   * @return whether the state is the session's to report, rather than one past its end
   */
  private boolean reportsAfterStop(ConnectorState state) {
    synchronized (lock) {
      if (phase instanceof Closed closed && closed.awaitsReport()) {
        phase = new Closed(state);
        return true;
      }
      return false;
    }
  }

  private void fail(String behavior, Error error) {
    try {
      raw.stop();
    } catch (RuntimeException | Error stopFailure) {
      if (stopFailure != error) {
        error.addSuppressed(stopFailure);
      }
      log.error(
          "Connection {} could not close after fatal behavior {}", sourceId, behavior, stopFailure);
    }
    log.error("Connection {} behavior {} failed fatally", sourceId, behavior, error);
    notifyListeners(listener -> listener.onError(sourceId, error), ON_ERROR);
    notifyStateChange(sourceId, ConnectorState.FAILED);
  }

  private void reconnect(Throwable cause) {
    Throwable stopFailure = null;
    try {
      raw.stop();
    } catch (RuntimeException | Error failure) {
      stopFailure = failure;
    }
    notifyStateChange(sourceId, ConnectorState.DISCONNECTED);
    notifyListeners(listener -> listener.onRestartRequested(sourceId, cause), "onRestartRequested");
    if (stopFailure != null) {
      var failure = stopFailure;
      log.error("Connection {} raw close failed during receive-idle reconnect", sourceId, failure);
      notifyListeners(listener -> listener.onError(sourceId, failure), ON_ERROR);
      BehaviorTaskExecutor.rethrowFailure(failure);
    }
  }

  private void notifyStateChange(UUID eventSourceId, ConnectorState state) {
    notifyListeners(listener -> listener.onStateChange(eventSourceId, state), "onStateChange");
  }

  private void notifyListeners(Consumer<ConnectorListener> notification, String callback) {
    for (var listener : listeners) {
      try {
        notification.accept(listener);
      } catch (Exception exception) {
        log.error(
            "Connector listener {} failed in {}",
            listener.getClass().getName(),
            callback,
            exception);
      }
    }
  }

  private static boolean isTerminal(ConnectorState state) {
    return switch (state) {
      case DISCONNECTED, STOPPED, INCOMPATIBLE, FAILED, UNKNOWN -> true;
      case NEW, CONNECTING, CONNECTED -> false;
    };
  }
}
