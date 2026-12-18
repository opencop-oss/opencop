// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import io.micrometer.core.instrument.MeterRegistry;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.context.SmartLifecycle;

/**
 * Shared leadership state machine for both modes: state and term, the listener list, ordered
 * single-thread dispatch, replay on late registration, metrics and the lifecycle template.
 *
 * <p>Every transition applies state, term and current grant under one monitor and enqueues its
 * callbacks before releasing it, so listeners see transitions in the order they happened and {@link
 * #isLeader()} changes before any callback runs. Callbacks run on the single {@code
 * leadership-events-<role>} thread.
 */
public abstract class AbstractLeadershipCoordinator
    implements LeadershipCoordinator, SmartLifecycle, DisposableBean {

  /**
   * Spring starts lifecycle beans in ascending phase and stops them in descending phase. This phase
   * starts after the web server ({@code MAX_VALUE - 2048}), its graceful shutdown ({@code MAX_VALUE
   * - 1024}), Kafka listener containers ({@code MAX_VALUE - 100}) and task executors ({@code
   * MAX_VALUE / 2}), which is the closest lifecycle point to an {@code ApplicationRunner} that
   * still precedes {@code ApplicationReadyEvent}. On shutdown it stops right after beans at {@code
   * MAX_VALUE} and before Kafka listeners and the web server's graceful drain, so the Lease is
   * released without waiting for request draining. Spring's task executors and schedulers may begin
   * shutting down earlier, on {@code ContextClosedEvent}, which precedes the lifecycle stop, so
   * revoke handlers must not rely on them accepting work.
   */
  private static final int LIFECYCLE_PHASE = Integer.MAX_VALUE - 1;

  static final Duration LISTENER_SHUTDOWN_WAIT = Duration.ofSeconds(5);
  private static final Duration EVENTS_TERMINATION_WAIT = Duration.ofSeconds(1);
  private static final Logger log = LoggerFactory.getLogger(AbstractLeadershipCoordinator.class);

  private final Object monitor = new Object();
  private final LeadershipRole role;
  private final String identity;
  private final Clock clock;
  private final LeadershipMetrics metrics;
  private final ExecutorService events;
  private final List<LeadershipListener> listeners = new ArrayList<>(); // guarded by monitor
  private LeadershipGrant currentGrant; // guarded by monitor; non-null only while LEADING
  private volatile LeadershipState state = LeadershipState.WAITING; // written under monitor
  private volatile int term; // written under monitor
  private volatile boolean running; // written by the lifecycle thread only

  protected AbstractLeadershipCoordinator(
      LeadershipRole role,
      LeadershipProperties.Mode mode,
      String identity,
      MeterRegistry meterRegistry,
      Clock clock) {
    this.role = Objects.requireNonNull(role, "role");
    this.identity = Objects.requireNonNull(identity, "identity");
    this.clock = Objects.requireNonNull(clock, "clock");
    // MDC is deliberately not propagated to the events thread: callbacks are process-level events,
    // not part of any request. The executor creates its thread lazily on the first dispatch.
    this.events =
        Executors.newSingleThreadExecutor(
            Thread.ofPlatform().name("leadership-events-" + role.name()).daemon(true).factory());
    this.metrics =
        new LeadershipMetrics(
            Objects.requireNonNull(meterRegistry, "meterRegistry"),
            role,
            mode,
            this::state,
            this::term,
            clock);
  }

  @Override
  public final LeadershipRole role() {
    return role;
  }

  @Override
  public final LeadershipState state() {
    return state;
  }

  @Override
  public final int term() {
    return term;
  }

  @Override
  public final boolean isLeading(int term) {
    // Under the monitor: grant() writes term before state, so two lock-free reads could pair the
    // LEADING of one term with the counter of the next.
    synchronized (monitor) {
      return state == LeadershipState.LEADING && this.term == term;
    }
  }

  @Override
  public final void addListener(LeadershipListener listener) {
    Objects.requireNonNull(listener, "listener");
    synchronized (monitor) {
      if (listeners.stream().anyMatch(registered -> registered == listener)) {
        return;
      }
      listeners.add(listener);
      if (state == LeadershipState.LEADING) {
        var grant = currentGrant;
        dispatch(List.of(listener), "grant", grant.term(), target -> target.onGranted(grant));
      }
    }
  }

  @Override
  public final void start() {
    if (running) {
      return;
    }
    if (state == LeadershipState.CLOSED) {
      log.warn(
          "Leadership coordinator for role={} is single-use and already stopped; not starting",
          role.name());
      return;
    }
    try {
      doStart();
    } catch (RuntimeException | Error e) {
      // CLOSED; a delivered grant still gets its SHUTDOWN revoke, with the same bounded wait as
      // stop(), and a failed start must not leave a thread behind.
      awaitShutdownDelivery(closeLeadership());
      shutdownEvents();
      throw e;
    }
    running = true;
  }

  @Override
  public final void stop() {
    if (!running) {
      shutdownEvents(); // idempotent; covers a stop after a failed start
      return;
    }
    try {
      awaitShutdownDelivery(closeLeadership());
      afterClose();
    } finally {
      shutdownEvents();
      running = false;
    }
  }

  @Override
  public final boolean isRunning() {
    return running;
  }

  @Override
  public final int getPhase() {
    return LIFECYCLE_PHASE;
  }

  // Spring's test context cache pauses lifecycle beans when it switches contexts and restarts them
  // later. A paused coordinator would stop, become CLOSED and never lead again, so it opts out.
  @Override
  public final boolean isPauseable() {
    return false;
  }

  // Runs after every lifecycle stop, and also when the context fails after this bean was created
  // but before start(), so resources created at construction (the Kubernetes client) never leak.
  @Override
  public final void destroy() {
    shutdownEvents(); // idempotent
    releaseResources(); // idempotent; no-op for static leadership
  }

  /** Begins leadership; static mode grants here, Lease mode starts contending. */
  protected abstract void doStart();

  /** Runs after the state is CLOSED and the SHUTDOWN revoke was delivered (bounded wait). */
  protected abstract void afterClose();

  /** Releases resources created at construction; must be idempotent. */
  protected void releaseResources() {
    // Nothing to release by default.
  }

  /** The holder this process last observed, for logs. */
  protected String observedHolder() {
    return identity;
  }

  /** The coordinator monitor; reentrant, so the transition methods may be called under it. */
  protected final Object transitionLock() {
    return monitor;
  }

  protected final Clock clock() {
    return clock;
  }

  protected final String identity() {
    return identity;
  }

  /**
   * Grants leadership unless CLOSED or already LEADING; the state is LEADING before any listener
   * runs. The future completes with the listener failures once every listener has handled it.
   */
  protected final Future<List<Throwable>> grant(LeadershipTransitionReason reason) {
    synchronized (monitor) {
      if (state == LeadershipState.CLOSED || state == LeadershipState.LEADING) {
        return CompletableFuture.completedFuture(List.of());
      }
      var previous = state;
      var grant = new LeadershipGrant(term + 1);
      term = grant.term();
      currentGrant = grant;
      state = LeadershipState.LEADING; // applied before dispatch
      metrics.transition(previous, LeadershipState.LEADING, reason);
      logTransition(previous, LeadershipState.LEADING, reason);
      return dispatch(
          List.copyOf(listeners), "grant", grant.term(), listener -> listener.onGranted(grant));
    }
  }

  /**
   * Revokes leadership with {@link LeadershipRevocation.Reason#RENEWAL_FAILED}; no-op unless
   * LEADING. {@code reason} is {@code RENEWAL_FAILED}, {@code RENEWAL_STALLED} or {@code
   * LEASE_RECORD_INVALID}.
   */
  protected final void loseLeadership(LeadershipTransitionReason reason) {
    synchronized (monitor) {
      if (state != LeadershipState.LEADING) {
        return;
      }
      var revocation = new LeadershipRevocation(term, LeadershipRevocation.Reason.RENEWAL_FAILED);
      currentGrant = null;
      state = LeadershipState.LOST; // applied before dispatch
      metrics.transition(LeadershipState.LEADING, LeadershipState.LOST, reason);
      log.warn(
          "Leadership lost role={} term={} reason={} identity={} holder={}; leader-only work"
              + " pauses, serving continues",
          role.name(),
          revocation.term(),
          reason.tagValue(),
          identity,
          observedHolder());
      dispatch(
          List.copyOf(listeners),
          "revoke",
          revocation.term(),
          listener -> listener.onRevoked(revocation));
    }
  }

  /**
   * Returns to WAITING and counts the transition; no-op when CLOSED, and when LEADING because only
   * a revoke may leave LEADING.
   */
  protected final void resumeWaiting(LeadershipTransitionReason reason) {
    synchronized (monitor) {
      var previous = state;
      if (previous == LeadershipState.CLOSED || previous == LeadershipState.LEADING) {
        return;
      }
      state = LeadershipState.WAITING;
      metrics.transition(previous, LeadershipState.WAITING, reason);
      logTransition(previous, LeadershipState.WAITING, reason);
    }
  }

  private Future<List<Throwable>> closeLeadership() {
    synchronized (monitor) {
      var previous = state;
      if (previous == LeadershipState.CLOSED) {
        return CompletableFuture.completedFuture(List.of());
      }
      state = LeadershipState.CLOSED;
      metrics.transition(previous, LeadershipState.CLOSED, LeadershipTransitionReason.SHUTDOWN);
      logTransition(previous, LeadershipState.CLOSED, LeadershipTransitionReason.SHUTDOWN);
      if (previous != LeadershipState.LEADING) {
        return CompletableFuture.completedFuture(List.of());
      }
      var revocation = new LeadershipRevocation(term, LeadershipRevocation.Reason.SHUTDOWN);
      currentGrant = null;
      return dispatch(
          List.copyOf(listeners),
          "revoke",
          revocation.term(),
          listener -> listener.onRevoked(revocation));
    }
  }

  private Future<List<Throwable>> dispatch(
      List<LeadershipListener> targets,
      String event,
      int eventTerm,
      Consumer<LeadershipListener> call) {
    return events.submit(() -> deliver(targets, event, eventTerm, call));
  }

  private List<Throwable> deliver(
      List<LeadershipListener> targets,
      String event,
      int eventTerm,
      Consumer<LeadershipListener> call) {
    var failures = new ArrayList<Throwable>();
    for (var listener : targets) {
      try {
        call.accept(listener);
      } catch (Throwable e) {
        // Errors too: one failing listener must not starve the others or the events thread.
        log.error(
            "Leadership listener {} failed on {} for role={} term={}",
            listener.getClass().getName(),
            event,
            role.name(),
            eventTerm,
            e);
        failures.add(e);
      }
    }
    return List.copyOf(failures);
  }

  private void awaitShutdownDelivery(Future<List<Throwable>> delivery) {
    try {
      delivery.get(LISTENER_SHUTDOWN_WAIT.toMillis(), TimeUnit.MILLISECONDS);
    } catch (TimeoutException _) {
      log.warn(
          "Leadership listeners for role={} did not finish the shutdown revoke within {};"
              + " continuing shutdown",
          role.name(),
          LISTENER_SHUTDOWN_WAIT);
    } catch (InterruptedException _) {
      Thread.currentThread().interrupt();
      log.warn(
          "Interrupted while waiting for the shutdown revoke for role={}; continuing shutdown",
          role.name());
    } catch (ExecutionException e) {
      log.warn("Shutdown revoke delivery failed for role={}", role.name(), e.getCause());
    }
  }

  private void shutdownEvents() {
    events.shutdown();
    try {
      if (!events.awaitTermination(EVENTS_TERMINATION_WAIT.toMillis(), TimeUnit.MILLISECONDS)) {
        reportDropped(events.shutdownNow());
      }
    } catch (InterruptedException _) {
      reportDropped(events.shutdownNow());
      Thread.currentThread().interrupt();
    }
  }

  private void reportDropped(List<Runnable> undelivered) {
    if (!undelivered.isEmpty()) {
      log.warn(
          "Leadership coordinator for role={} stopped with {} listener deliveries still queued;"
              + " they were dropped",
          role.name(),
          undelivered.size());
    }
  }

  private void logTransition(
      LeadershipState from, LeadershipState to, LeadershipTransitionReason reason) {
    log.info(
        "Leadership transition role={} {}->{} term={} reason={} identity={} holder={}",
        role.name(),
        from,
        to,
        term,
        reason.tagValue(),
        identity,
        observedHolder());
  }
}
