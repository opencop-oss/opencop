// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import com.opencop.core.sdk.helper.InstanceIdentity;
import com.opencop.core.sdk.technical.leadership.AbstractLeadershipCoordinator;
import com.opencop.core.sdk.technical.leadership.LeadershipProperties;
import com.opencop.core.sdk.technical.leadership.LeadershipRole;
import com.opencop.core.sdk.technical.leadership.LeadershipState;
import com.opencop.core.sdk.technical.leadership.LeadershipTransitionReason;
import com.opencop.core.sdk.technical.leadership.kubernetes.ElectorTermFactory.ElectorTerm;
import com.opencop.core.sdk.technical.leadership.kubernetes.ElectorTermFactory.TermCallbacks;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CancellationException;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Kubernetes Lease leadership (mode {@code kubernetes}).
 *
 * <p>Contends for the pre-created Lease {@code opencop-<role>-leader} with RBAC {@code get} and
 * {@code patch} only. The process serves regardless of the outcome: leader-only work runs between a
 * grant and a revoke, and contention continues after a loss. A bare Lease record is initialized; a
 * missing Lease is reported loudly and retried, never created.
 *
 * <p>Owned reliability implication: if a pod cannot renew the Lease for longer than the renew
 * deadline, for example because it cannot reach the Kubernetes API, it gives up leadership and its
 * leader-only work pauses until the Lease is reacquired; serving continues. This is inherent to
 * heartbeat-based election.
 *
 * <p>The contention loop checks a leading term at least once per retry period and revokes locally
 * once the read before its last successful Lease write started more than the renew deadline ago,
 * whatever fabric8's own renew loop is doing (fabric8 measures its deadline from the end of a
 * renewal and releases the Lease before its stop callback, which an outage can delay). The local
 * revoke therefore lands at most renew deadline plus retry period after the last renewal: since the
 * renew deadline is shorter than the lease duration, it trails the Lease's expiry by at most one
 * poll interval, and it precedes the expiry when renew deadline plus retry period is below the
 * lease duration, as with the defaults.
 *
 * <p>On graceful stop, release-on-cancel shortens the Lease to one second so a successor takes over
 * in seconds. Leadership is not a fence: a revoked process may finish an already-started call after
 * a new leader begins, so leader-only work must stay idempotent.
 */
public final class LeaseLeadership extends AbstractLeadershipCoordinator {

  // Bounds the synchronous release inside fabric8's cancel(). One API call can take about 6 s, so
  // during an API outage this wait often lapses; that is expected (WARN here, and fabric8 logs the
  // failed release at ERROR) and the Lease then expires after the lease duration instead.
  static final Duration RELEASE_WAIT = Duration.ofSeconds(3);

  private static final Duration LOOP_JOIN_WAIT = Duration.ofSeconds(2);
  // The pod name, passed through the Downward API; the identity falls back to the instance ID.
  private static final String POD_NAME_VARIABLE = "POD_NAME";
  // Characters of a random per-process ID appended to the identity, so a restarted container in the
  // same pod never inherits its predecessor's claim.
  private static final int BOOT_SUFFIX_LENGTH = 8;
  private static final Duration PREFLIGHT_LOG_INTERVAL = Duration.ofMinutes(1);
  private static final Duration CONTENTION_ERROR_LOG_INTERVAL = Duration.ofMinutes(1);
  private static final Logger log = LoggerFactory.getLogger(LeaseLeadership.class);

  private final LeadershipProperties.Kubernetes settings;
  private final ElectorTermFactory terms;
  private final LeaseMetrics leaseMetrics;
  private final Duration watchdogWindow; // non-leading term: 2 x (lease + renew + retry)
  private int attempts; // guarded by transitionLock()
  private int activeAttempt; // guarded by transitionLock(); 0 when no term is current
  private ElectorTerm currentTerm; // guarded by transitionLock()
  private volatile String observedHolder;
  private volatile Thread contention;
  private LeasePreflight.Outcome lastReportedFailure; // contention thread only
  private Instant lastFailureLog; // contention thread only
  private Class<?> lastContentionError; // contention thread only; null after a clean round
  private Instant lastContentionErrorLog; // contention thread only

  LeaseLeadership(
      LeadershipRole role,
      LeadershipProperties.Kubernetes settings,
      ElectorTermFactory terms,
      String identity,
      MeterRegistry meterRegistry,
      Clock clock) {
    super(role, LeadershipProperties.Mode.KUBERNETES, identity, meterRegistry, clock);
    this.settings = Objects.requireNonNull(settings, "settings");
    this.terms = Objects.requireNonNull(terms, "terms");
    this.leaseMetrics = new LeaseMetrics(meterRegistry, role);
    this.watchdogWindow =
        settings
            .leaseDuration()
            .plus(settings.renewDeadline())
            .plus(settings.retryPeriod())
            .multipliedBy(2);
  }

  /**
   * Builds the Lease coordinator for a pod. Local configuration errors (unreadable token or CA,
   * unresolvable namespace) fail here; remote problems never do.
   */
  public static LeaseLeadership create(
      LeadershipRole role,
      LeadershipProperties.Kubernetes settings,
      MeterRegistry meterRegistry,
      Clock clock) {
    var clientFactory = new KubernetesLeaseClientFactory(settings, clock); // local errors fail here
    var client = clientFactory.createClient();
    try {
      var identity = leaseIdentity(role, System.getenv(POD_NAME_VARIABLE), UUID.randomUUID());
      var terms =
          new Fabric8ElectorTermFactory(
              client, clientFactory.namespace(), settings, identity, role, meterRegistry, clock);
      return new LeaseLeadership(role, settings, terms, identity, meterRegistry, clock);
    } catch (RuntimeException e) {
      client.close();
      throw e;
    }
  }

  /**
   * POD_NAME when present, else InstanceIdentity; plus a per-JVM boot suffix so a restarted
   * container in the same pod never inherits a previous claim.
   */
  static String leaseIdentity(LeadershipRole role, String podName, UUID bootId) {
    var base =
        podName == null || podName.isBlank()
            ? InstanceIdentity.resolveInstanceId(role.name())
            : podName.strip();
    return base + "-" + bootId.toString().substring(0, BOOT_SUFFIX_LENGTH);
  }

  @Override
  protected void doStart() {
    log.info(
        "Leadership contending role={} identity={} lease={} leaseDuration={} renewDeadline={}"
            + " retryPeriod={} reacquireBackoff={}",
        role().name(),
        identity(),
        terms.describeLease(),
        settings.leaseDuration(),
        settings.renewDeadline(),
        settings.retryPeriod(),
        settings.reacquireBackoff());
    // Returns immediately: the service serves without leadership while this thread contends.
    contention =
        Thread.ofPlatform()
            .name("leadership-contention-" + role().name())
            .daemon(true)
            .start(this::contend);
  }

  @Override
  protected void afterClose() {
    ElectorTerm term;
    synchronized (transitionLock()) {
      term = currentTerm;
      currentTerm = null;
    }
    if (term != null) {
      cancelBounded(term); // release-on-cancel shortens the Lease to one second
    }
    stopContention();
    terms.close();
  }

  @Override
  protected void releaseResources() {
    terms.close(); // idempotent; covers a context that fails before start()
  }

  @Override
  protected String observedHolder() {
    var holder = observedHolder;
    return holder == null ? "none" : holder;
  }

  private void contend() {
    var keepGoing = true;
    while (keepGoing && state() != LeadershipState.CLOSED) {
      try {
        keepGoing = contendOnce();
        lastContentionError = null;
      } catch (RuntimeException e) {
        if (state() == LeadershipState.CLOSED) {
          // Shutdown closed the client under us; not a failure worth an ERROR.
          log.debug("Leadership contention for role={} ended during shutdown", role().name(), e);
          return;
        }
        // The contention loop is the only recovery owner: no preflight or term failure may end it.
        reportContentionError(e);
        keepGoing = pause();
      }
    }
  }

  // Rate-limited like the preflight ERROR: a persistent failure repeats every back-off, so it is
  // logged at ERROR once a minute per exception type and at DEBUG in between.
  private void reportContentionError(RuntimeException error) {
    var type = error.getClass();
    var now = clock().instant();
    if (type == lastContentionError
        && Duration.between(lastContentionErrorLog, now).compareTo(CONTENTION_ERROR_LOG_INTERVAL)
            < 0) {
      log.debug(
          "Leadership contention error for role={} repeated; retrying after {}",
          role().name(),
          settings.reacquireBackoff(),
          error);
      return;
    }
    lastContentionError = type;
    lastContentionErrorLog = now;
    log.error(
        "Leadership contention error for role={}; retrying after {} (logged at most once a"
            + " minute per error type)",
        role().name(),
        settings.reacquireBackoff(),
        error);
  }

  private boolean contendOnce() {
    var preflight = terms.preflight();
    if (state() == LeadershipState.CLOSED) {
      return false; // shutdown interrupted or closed the client under the preflight
    }
    reportPreflight(preflight); // metrics + rate-limited ERROR on failure
    if (!preflight.outcome().ready()) {
      return pause(); // stay WAITING; retry after the back-off
    }
    var started = beginTerm();
    if (started.isEmpty()) {
      return false; // CLOSED
    }
    var term = started.get();
    var end = awaitTermEnd(term);
    if (state() == LeadershipState.CLOSED || end instanceof TermEnd.Interrupted) {
      return false;
    }
    var reason = settle(term, end);
    if (!pause()) {
      return false;
    }
    resumeWaiting(reason);
    return true;
  }

  private Optional<ElectorTerm> beginTerm() {
    synchronized (transitionLock()) {
      if (state() == LeadershipState.CLOSED) {
        return Optional.empty();
      }
      var attempt = ++attempts;
      activeAttempt = attempt;
      currentTerm = terms.startTerm(attempt, new AttemptCallbacks(attempt)); // non-blocking
      return Optional.of(currentTerm);
    }
  }

  private TermEnd awaitTermEnd(ElectorTerm term) {
    var completion = relay(term.completion());
    while (true) {
      try {
        completion.get(settings.retryPeriod().toMillis(), TimeUnit.MILLISECONDS);
        return new TermEnd.Completed();
      } catch (ExecutionException e) {
        return new TermEnd.Failed(e.getCause());
      } catch (CancellationException _) {
        return new TermEnd.Cancelled();
      } catch (InterruptedException _) {
        Thread.currentThread().interrupt();
        return new TermEnd.Interrupted();
      } catch (TimeoutException _) {
        var stuck = checkLiveness(term);
        if (stuck.isPresent()) {
          return stuck.get();
        }
      }
    }
  }

  /**
   * A future that completes as the term's does but runs none of its stages. A thread waiting in
   * {@code get()} may run the dependent stages of the future it waits on, and fabric8 makes its
   * release-on-cancel call in one of them. Waiting on the term itself, the contention thread could
   * make that call during shutdown, where {@link #stopContention()} interrupts it and the Lease
   * expires instead of being released; the relay leaves it to the bounded release thread.
   */
  private static CompletableFuture<Object> relay(CompletableFuture<?> termCompletion) {
    var relay = new CompletableFuture<Object>();
    termCompletion.whenComplete(
        (value, failure) -> {
          if (failure == null) {
            relay.complete(value);
          } else {
            relay.completeExceptionally(failure); // a cancellation stays a CancellationException
          }
        });
    return relay;
  }

  /**
   * Decides, detaches and (for a stalled leader) revokes in one locked section, so no callback of
   * this term can grant or revoke between the watchdog's decision and the detach.
   *
   * <p>A leading term is judged by its last successful renewal, because its reads can keep
   * succeeding while every write fails; a following term, which never writes, by its last read.
   */
  private Optional<TermEnd> checkLiveness(ElectorTerm term) {
    synchronized (transitionLock()) {
      if (term.recordInvalid()) {
        activeAttempt = 0;
        var wasLeading = isLeader();
        if (wasLeading) {
          loseLeadership(LeadershipTransitionReason.LEASE_RECORD_INVALID);
        }
        return Optional.of(new TermEnd.RecordInvalid(wasLeading));
      }
      var now = clock().instant();
      if (isLeader()) {
        var sinceRenewal = Duration.between(term.lastRenewalStart(), now);
        if (sinceRenewal.compareTo(settings.renewDeadline()) <= 0) {
          return Optional.empty();
        }
        activeAttempt = 0;
        // State and revoke first, so isLeader() is false before any I/O.
        loseLeadership(LeadershipTransitionReason.RENEWAL_STALLED);
        return Optional.of(new TermEnd.Stalled(sinceRenewal));
      }
      var idle = Duration.between(term.lastActivity(), now);
      if (idle.compareTo(watchdogWindow) <= 0) {
        return Optional.empty();
      }
      activeAttempt = 0;
      return Optional.of(new TermEnd.Abandoned(idle));
    }
  }

  private LeadershipTransitionReason settle(ElectorTerm term, TermEnd end) {
    // Exhaustive, so a new TermEnd must decide here whether the term is abandoned and which reason
    // the return to WAITING carries when leadership was not lost in it.
    var settlement =
        switch (end) {
          case TermEnd.Stalled(var sinceRenewal) -> {
            warnStalled(sinceRenewal);
            yield new Settlement(true, LeadershipTransitionReason.TERM_FAILED);
          }
          case TermEnd.Abandoned(var idle) -> {
            warnAbandoned(idle);
            yield new Settlement(true, LeadershipTransitionReason.WATCHDOG);
          }
          case TermEnd.RecordInvalid(var wasLeading) -> {
            warnRecordInvalid(wasLeading);
            yield new Settlement(true, LeadershipTransitionReason.LEASE_RECORD_INVALID);
          }
          case TermEnd.Failed(var cause) -> {
            log.warn(
                "Leadership elector term for role={} failed; contending again after {}",
                role().name(),
                settings.reacquireBackoff(),
                cause);
            yield new Settlement(false, LeadershipTransitionReason.TERM_FAILED);
          }
          case TermEnd.Completed() -> {
            log.info(
                "Leadership elector term for role={} ended; contending again after {}",
                role().name(),
                settings.reacquireBackoff());
            yield new Settlement(false, LeadershipTransitionReason.TERM_FAILED);
          }
          case TermEnd.Cancelled() -> {
            log.warn(
                "Leadership elector term for role={} was cancelled unexpectedly; contending again",
                role().name());
            yield new Settlement(false, LeadershipTransitionReason.TERM_FAILED);
          }
          // The caller returns before settling an interrupted term; were it settled, it would be
          // an ordinary ended term.
          case TermEnd.Interrupted() ->
              new Settlement(false, LeadershipTransitionReason.TERM_FAILED);
        };
    var lost = detachTerm();
    if (settlement.abandoned()) {
      // Already detached by checkLiveness, so callbacks fired during the cancel are ignored.
      cancelBounded(term);
      leaseMetrics.termAbandoned();
    }
    return lost ? LeadershipTransitionReason.BACKOFF_ELAPSED : settlement.reasonUnlessLost();
  }

  private void warnStalled(Duration sinceRenewal) {
    log.warn(
        "Leading elector for role={} had not renewed the Lease {} for {} (renew deadline {});"
            + " revoked locally, restarting contention",
        role().name(),
        terms.describeLease(),
        sinceRenewal,
        settings.renewDeadline());
  }

  private void warnAbandoned(Duration idle) {
    log.warn(
        "Leadership elector term for role={} made no Lease progress for {} (window {}); abandoning"
            + " it and starting a new term",
        role().name(),
        idle,
        watchdogWindow);
  }

  private void warnRecordInvalid(boolean wasLeading) {
    log.warn(
        "Leadership elector term for role={} read a Lease record {} it cannot use{}; abandoning it,"
            + " the next Lease check completes the record",
        role().name(),
        terms.describeLease(),
        wasLeading ? " while leading and revoked locally" : "");
  }

  /** Clears the current term; returns whether leadership was lost in it. */
  private boolean detachTerm() {
    synchronized (transitionLock()) {
      activeAttempt = 0;
      currentTerm = null;
      if (state() == LeadershipState.LEADING) {
        log.warn(
            "Leadership elector term for role={} ended without a stop callback; revoking",
            role().name());
        loseLeadership(LeadershipTransitionReason.RENEWAL_FAILED);
      }
      return state() == LeadershipState.LOST;
    }
  }

  private void cancelBounded(ElectorTerm term) {
    var release =
        Thread.ofPlatform()
            .name("leadership-release-" + role().name())
            .daemon(true)
            .start(() -> cancelQuietly(term));
    try {
      if (!release.join(RELEASE_WAIT)) {
        log.warn(
            "Releasing the Lease {} for role={} did not finish within {}; it expires after {}"
                + " instead",
            terms.describeLease(),
            role().name(),
            RELEASE_WAIT,
            settings.leaseDuration());
      }
    } catch (InterruptedException _) {
      Thread.currentThread().interrupt();
      log.warn(
          "Interrupted while releasing the Lease {} for role={}",
          terms.describeLease(),
          role().name());
    }
  }

  private void cancelQuietly(ElectorTerm term) {
    try {
      term.cancel();
    } catch (RuntimeException e) {
      log.warn(
          "Cancelling the leadership elector term for role={} failed; the Lease expires instead",
          role().name(),
          e);
    }
  }

  private void stopContention() {
    var thread = contention;
    if (thread == null) {
      return;
    }
    thread.interrupt();
    try {
      if (!thread.join(LOOP_JOIN_WAIT)) {
        log.warn(
            "Leadership contention thread for role={} did not stop within {}",
            role().name(),
            LOOP_JOIN_WAIT);
      }
    } catch (InterruptedException _) {
      Thread.currentThread().interrupt();
    }
  }

  private boolean pause() {
    try {
      Thread.sleep(settings.reacquireBackoff());
      return state() != LeadershipState.CLOSED;
    } catch (InterruptedException _) {
      Thread.currentThread().interrupt();
      return false;
    }
  }

  private void reportPreflight(LeasePreflight.Result result) {
    var outcome = result.outcome();
    if (outcome.ready()) {
      if (lastReportedFailure != null) {
        log.info(
            "Leadership Lease {} is usable again for role={}; contending",
            terms.describeLease(),
            role().name());
      }
      lastReportedFailure = null;
      return;
    }
    leaseMetrics.preflightFailed(outcome);
    if (outcome == LeasePreflight.Outcome.CONFLICT) {
      // The record changed between this read and write, typically because a replica initialized it
      // at the same time. The next round reads it again, so nothing needs fixing.
      log.info(
          "Leadership Lease {} was changed by another process while role={} initialized it,"
              + " usually a replica starting at the same time; contending again after {}",
          terms.describeLease(),
          role().name(),
          settings.reacquireBackoff());
      return;
    }
    var now = clock().instant();
    if (outcome == lastReportedFailure
        && Duration.between(lastFailureLog, now).compareTo(PREFLIGHT_LOG_INTERVAL) < 0) {
      return;
    }
    lastReportedFailure = outcome;
    lastFailureLog = now;
    // With the API failure's stack, at most once a minute: the detail alone may not name the fault.
    log.error(
        "Leadership Lease {} is not usable for role={}: {} ({}); this process keeps serving, will"
            + " not lead until it is fixed, and retries every {}",
        terms.describeLease(),
        role().name(),
        outcome,
        result.detail(),
        settings.reacquireBackoff(),
        result.cause());
  }

  /**
   * How to settle an ended term: whether the watchdog abandoned it (so it is cancelled and
   * counted), and the reason for the return to WAITING when leadership was not lost in it.
   */
  private record Settlement(boolean abandoned, LeadershipTransitionReason reasonUnlessLost) {}

  /** How an elector term ended, as seen by the contention loop. */
  private sealed interface TermEnd {

    /** fabric8 completed the term (leading ended). */
    record Completed() implements TermEnd {}

    /** The term's future failed. */
    record Failed(Throwable cause) implements TermEnd {}

    /** The term's future was cancelled. */
    record Cancelled() implements TermEnd {}

    /** Not leading, no Lease read for the watchdog window. */
    record Abandoned(Duration idle) implements TermEnd {}

    /** A Lease read failed on a record the elector cannot use; revoked first if leading. */
    record RecordInvalid(boolean wasLeading) implements TermEnd {}

    /** Leading, no successful Lease renewal within the renew deadline. */
    record Stalled(Duration sinceRenewal) implements TermEnd {}

    /** The contention thread was interrupted (shutdown). */
    record Interrupted() implements TermEnd {}
  }

  /** fabric8 callbacks for one attempt; callbacks from a superseded attempt are ignored. */
  private final class AttemptCallbacks implements TermCallbacks {

    private final int attempt;

    AttemptCallbacks(int attempt) {
      this.attempt = attempt;
    }

    @Override
    public void onStartLeading() {
      synchronized (transitionLock()) {
        if (attempt != activeAttempt) {
          log.debug(
              "Ignoring a start-leading callback from superseded attempt {} for role={}",
              attempt,
              role().name());
          return;
        }
        grant(
            LeadershipTransitionReason.ACQUIRED); // result ignored: Lease-mode failures are logged
      }
    }

    @Override
    public void onStopLeading() {
      synchronized (transitionLock()) {
        if (attempt == activeAttempt) {
          loseLeadership(LeadershipTransitionReason.RENEWAL_FAILED); // no-op unless LEADING
        }
      }
    }

    @Override
    public void onNewLeader(String holder) {
      synchronized (transitionLock()) {
        if (attempt != activeAttempt) {
          return; // a superseded term's view of the holder is stale
        }
        var previous = observedHolder;
        observedHolder = holder;
        if (!Objects.equals(previous, holder)) {
          log.info(
              "Leadership holder observed role={} holder={} identity={}",
              role().name(),
              holder,
              identity());
        }
      }
    }
  }
}
