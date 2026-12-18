// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.leadership;

import com.opencop.core.api.general.ports.usecase.connection.byod.ByodReconciliation;
import com.opencop.core.api.general.ports.usecase.source.AutoStartResult;
import com.opencop.core.api.general.ports.usecase.source.DataSourceAutoStart;
import com.opencop.core.api.general.technical.config.CoreProperties;
import com.opencop.core.api.general.technical.config.DataSourceStartupCoordinator;
import com.opencop.core.sdk.ports.gateway.api.ConnectInstanceResolver;
import com.opencop.core.sdk.technical.leadership.LeadershipCoordinator;
import com.opencop.core.sdk.technical.leadership.LeadershipGrant;
import com.opencop.core.sdk.technical.leadership.LeadershipListener;
import com.opencop.core.sdk.technical.leadership.LeadershipRevocation;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Objects;
import java.util.OptionalInt;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Core's leader-only boot-time work, attempted once per process: data-source auto-start and BYOD
 * reconciliation.
 *
 * <p>The work runs only when both of these hold: this listener has handled a leadership grant that
 * was still current, and Core's {@code ApplicationRunner}s have finished ({@link
 * #applicationRunnersFinished()}), so the work never runs ahead of the explicitly ordered startup
 * runners it depends on, such as integration catalog synchronization and plugin-mapper registration
 * (runners without an explicit order run in no defined sequence relative to it, as in the earlier
 * runner-based startup). Whichever of the two happens last runs the work, and leadership is checked
 * again at that moment:
 *
 * <ul>
 *   <li>Static leadership grants during lifecycle start, before the runners; the work then runs on
 *       the runner thread, before the application reports ready, and a reconciliation exception
 *       fails startup as an {@code ApplicationRunner} failure would.
 *   <li>Kubernetes Lease leadership grants whenever this Core acquires the Lease. If this listener
 *       has handled a current grant by the time the runners finish, the work runs on the runner
 *       thread, as in static mode; otherwise the grant's own callback runs it on the
 *       leadership-events thread, where a failure is logged and counted.
 * </ul>
 *
 * <p>Auto-start runs on its own virtual thread; the reconciliations run on the calling thread. A
 * grant that a revoke or a newer grant has already overtaken is skipped and leaves the work to the
 * next grant. After the attempt, later grants run nothing, even when the attempt failed: recurring
 * leader-only work resumes through the schedulers' per-tick leader checks, and the assignment
 * reconciler repairs socket-assignment drift. A failed BYOD reconciliation is repaired only when a
 * Core process that has not attempted the work yet takes leadership.
 *
 * <p>A revoke interrupts auto-start only while it still waits for Connect workers; it then ends as
 * {@link DataSourceStartupCoordinator.AutoStartStatus#ABORTED} without publishing. Once publishing
 * has begun it runs to the end: publishes are idempotent desired state, and leadership is not a
 * fence.
 *
 * <p>Every step's result is counted in {@value #BOOT_WORK_METER}, tagged {@code step} ({@code
 * byod}, {@code auto_start}) and {@code outcome} ({@code completed}, {@code partial}, {@code
 * failed}, {@code skipped}, {@code aborted}).
 */
public final class LeaderStartupWork implements LeadershipListener {

  /** Counter: boot-time work steps, tagged {@code step} and {@code outcome}. */
  public static final String BOOT_WORK_METER = "opencop_core_leader_boot_work_total";

  private static final Logger log = LoggerFactory.getLogger(LeaderStartupWork.class);

  private final ByodReconciliation byodReconciliation;
  private final DataSourceAutoStart autoStartService;
  private final CoreProperties.AutoStart autoStart;
  private final ConnectInstanceResolver connectInstances;
  private final DataSourceStartupCoordinator startupCoordinator;
  private final LeadershipCoordinator leadership;
  private final MeterRegistry meterRegistry;
  private final Object phaseLock = new Object();
  private AutoStartPhase phase = new AutoStartPhase.NotStarted(); // guarded by phaseLock
  // liveGrantTerm, runnersFinished and bootWorkAttempted are guarded by bootLock: both the
  // leadership-events thread (onGranted) and the thread running Core's ApplicationRunners
  // (applicationRunnersFinished) use them. The lock only decides which thread runs the work; the
  // work itself runs outside it. The only other lock taken while it is held is the coordinator's
  // own monitor, briefly, in isLeading; the coordinator never calls back while holding it.
  private final Object bootLock = new Object();
  private int liveGrantTerm; // the last handled grant that was current; 0 before any
  private boolean runnersFinished;
  private boolean bootWorkAttempted;

  public LeaderStartupWork(
      ByodReconciliation byodReconciliation,
      DataSourceAutoStart autoStartService,
      CoreProperties.AutoStart autoStart,
      ConnectInstanceResolver connectInstances,
      DataSourceStartupCoordinator startupCoordinator,
      LeadershipCoordinator leadership,
      MeterRegistry meterRegistry) {
    this.byodReconciliation = Objects.requireNonNull(byodReconciliation, "byodReconciliation");
    this.autoStartService = Objects.requireNonNull(autoStartService, "autoStartService");
    this.autoStart = Objects.requireNonNull(autoStart, "autoStart");
    this.connectInstances = Objects.requireNonNull(connectInstances, "connectInstances");
    this.startupCoordinator = Objects.requireNonNull(startupCoordinator, "startupCoordinator");
    this.leadership = Objects.requireNonNull(leadership, "leadership");
    this.meterRegistry = Objects.requireNonNull(meterRegistry, "meterRegistry");
  }

  @Override
  public void onGranted(LeadershipGrant grant) {
    if (claimBootWorkOnGrant(grant.term())) {
      log.info("Core leadership granted (term {}); running leader startup work", grant.term());
      runBootWork(grant.term());
    }
  }

  /**
   * Called once, by the {@code ApplicationRunner} that runs after Core's explicitly ordered
   * runners. Runs the boot-time work on the calling thread when a current grant was already
   * handled, so a reconciliation exception propagates to the caller; otherwise the next current
   * grant runs it.
   */
  public void applicationRunnersFinished() {
    var term = claimBootWorkOnRunnersFinished();
    if (term.isPresent()) {
      log.info(
          "Core startup runners finished; running leader startup work for leadership term {}",
          term.getAsInt());
      runBootWork(term.getAsInt());
    }
  }

  private boolean claimBootWorkOnGrant(int grantTerm) {
    synchronized (bootLock) {
      if (bootWorkAttempted) {
        log.info(
            "Core leadership granted again (term {}); boot-time work was already attempted in this"
                + " process, recurring leader work resumes",
            grantTerm);
        return false;
      }
      if (!stillLeading(grantTerm)) {
        // Overtaken by a revoke, or by a newer grant already queued behind this callback. The
        // work stays unclaimed, so the next grant runs it under its own term.
        log.info(
            "Core leadership grant for term {} is no longer current (leadership {}, term {});"
                + " boot-time work waits for the next grant",
            grantTerm,
            leadership.state(),
            leadership.term());
        return false;
      }
      liveGrantTerm = grantTerm;
      if (!runnersFinished) {
        log.info(
            "Core leadership granted (term {}); leader startup work runs once Core's startup"
                + " runners finish",
            grantTerm);
        return false;
      }
      // Attempted, not succeeded: a failure is never retried on a later grant.
      bootWorkAttempted = true;
      return true;
    }
  }

  private OptionalInt claimBootWorkOnRunnersFinished() {
    synchronized (bootLock) {
      runnersFinished = true;
      if (bootWorkAttempted) {
        return OptionalInt.empty();
      }
      if (liveGrantTerm == 0) {
        log.info("Core startup runners finished; leader startup work waits for a leadership grant");
        return OptionalInt.empty();
      }
      if (!stillLeading(liveGrantTerm)) {
        log.info(
            "Core startup runners finished, but the grant for term {} is no longer current"
                + " (leadership {}, term {}); leader startup work waits for the next grant",
            liveGrantTerm,
            leadership.state(),
            leadership.term());
        return OptionalInt.empty();
      }
      bootWorkAttempted = true;
      return OptionalInt.of(liveGrantTerm);
    }
  }

  private void runBootWork(int grantTerm) {
    // Auto-start first: a failing reconciliation below must not leave it PENDING, which would hold
    // the assignment reconciler off for the life of this process.
    startAutoStart(grantTerm);
    reconcileByod(grantTerm);
  }

  @Override
  public void onRevoked(LeadershipRevocation revocation) {
    synchronized (phaseLock) {
      switch (phase) {
        case AutoStartPhase.WaitingForConnect(var thread) -> {
          log.info(
              "Core leadership revoked (term {}, {}); stopping auto-start before it publishes",
              revocation.term(),
              revocation.reason());
          thread.interrupt();
        }
        case AutoStartPhase.NotStarted _,
            AutoStartPhase.Publishing _,
            AutoStartPhase.Finished _ -> {
          // Nothing to stop: auto-start has not started, is already publishing, or is done.
        }
      }
    }
  }

  private void startAutoStart(int grantTerm) {
    if (!autoStart.isEnabled()) {
      log.info("Core startup: auto-start enabled data sources disabled, skipping");
      finishAutoStart(BootOutcome.SKIPPED);
      return;
    }
    startupCoordinator.autoStartStarted();
    // Its own thread: startup waits for the reconciliations but not for the Connect wait, which can
    // last connect-ready-timeout-seconds.
    var thread =
        Thread.ofVirtual().name("core-auto-start").unstarted(() -> runAutoStart(grantTerm));
    synchronized (phaseLock) {
      // Re-checked under the lock onRevoked takes: a revoke that landed between claiming the work
      // and this point found NotStarted and had nothing to interrupt, so it must be caught here
      // rather than after a Connect wait that can last connect-ready-timeout-seconds.
      if (!stillLeading(grantTerm)) {
        log.info(
            "Core leadership ended before auto-start began (grant term {}); auto-start aborted",
            grantTerm);
        finishAutoStart(BootOutcome.ABORTED);
        phase = new AutoStartPhase.Finished();
        return;
      }
      phase = new AutoStartPhase.WaitingForConnect(thread);
      thread.start();
    }
  }

  private void runAutoStart(int grantTerm) {
    try {
      int expected = autoStart.getExpectedConnectInstances();
      var timeout = Duration.ofSeconds(autoStart.getConnectReadyTimeoutSeconds());
      var waitStart = Instant.now();
      // Keep healthy workers available during discovery, then expire captured registrations whose
      // heartbeats did not advance while the wait ran.
      var routableInstances = connectInstances.getRoutableInstancesForStartup(timeout, expected);
      if (!enterPublishing(grantTerm)) {
        finishAutoStart(BootOutcome.ABORTED);
        log.info(
            "Core startup: auto-start aborted before publishing; leadership term {} ended",
            grantTerm);
        return;
      }
      logConnectWait(
          routableInstances.size(),
          expected,
          Duration.between(waitStart, Instant.now()).toSeconds());
      log.info("Core startup: auto-starting enabled data sources...");
      var result = autoStartService.autoStartEnabledDataSources(routableInstances);
      reportAutoStartResult(result);
    } catch (RuntimeException e) {
      recordRunFailure(grantTerm, e);
    } finally {
      synchronized (phaseLock) {
        phase = new AutoStartPhase.Finished();
      }
    }
  }

  // Under the lock onRevoked takes, so a revoke either interrupts the Connect wait or finds
  // publishing already under way, never both. The Connect wait can swallow the interrupt, so
  // leadership is re-checked as well.
  private boolean enterPublishing(int grantTerm) {
    synchronized (phaseLock) {
      if (Thread.interrupted() || !stillLeading(grantTerm)) {
        return false;
      }
      phase = new AutoStartPhase.Publishing();
      return true;
    }
  }

  private void reportAutoStartResult(AutoStartResult result) {
    var outcome = resultOutcome(result);
    (outcome == BootOutcome.COMPLETED ? log.atInfo() : log.atWarn())
        .log(
            "Core startup: auto-start attempt outcome={} successCount={} failCount={}"
                + " totalEnabled={}",
            outcome.tagValue(),
            result.successCount(),
            result.failCount(),
            result.totalEnabled());
    finishAutoStart(outcome);
  }

  private static BootOutcome resultOutcome(AutoStartResult result) {
    if (result.failCount() == 0) {
      return BootOutcome.COMPLETED;
    }
    return result.successCount() > 0 ? BootOutcome.PARTIAL : BootOutcome.FAILED;
  }

  // Every auto-start ending goes through here. It counts before the status changes, so anything
  // that sees the status, such as the assignment reconciler it releases, also sees the count.
  private void finishAutoStart(BootOutcome outcome) {
    Runnable publishStatus =
        switch (outcome) {
          case COMPLETED -> startupCoordinator::autoStartCompleted;
          case PARTIAL -> startupCoordinator::autoStartPartial;
          case FAILED -> startupCoordinator::autoStartFailed;
          case SKIPPED -> startupCoordinator::autoStartSkipped;
          case ABORTED -> startupCoordinator::autoStartAborted;
        };
    count(BootStep.AUTO_START, outcome);
    publishStatus.run();
  }

  // True while this process still leads in grantTerm, read as one observation of state and term,
  // so a revoke followed by a quick new grant reads as ended.
  private boolean stillLeading(int grantTerm) {
    return leadership.isLeading(grantTerm);
  }

  // ABORTED promises that nothing was published, so a failure once publishing began is FAILED
  // even when leadership has ended meanwhile.
  private void recordRunFailure(int grantTerm, RuntimeException failure) {
    var leadershipEnded = Thread.currentThread().isInterrupted() || !stillLeading(grantTerm);
    if (!publishingStarted() && leadershipEnded) {
      finishAutoStart(BootOutcome.ABORTED);
      log.warn(
          "Core startup: auto-start stopped before publishing after leadership term {} ended: {}",
          grantTerm,
          failure.toString());
      return;
    }
    finishAutoStart(BootOutcome.FAILED);
    log.error("Data source auto-start failed", failure);
  }

  private boolean publishingStarted() {
    synchronized (phaseLock) {
      return switch (phase) {
        case AutoStartPhase.Publishing _ -> true;
        case AutoStartPhase.NotStarted _,
            AutoStartPhase.WaitingForConnect _,
            AutoStartPhase.Finished _ ->
            false;
      };
    }
  }

  private void reconcileByod(int grantTerm) {
    try {
      byodReconciliation.reconcile();
    } catch (RuntimeException e) {
      count(BootStep.BYOD, BootOutcome.FAILED);
      // Without the stack trace: the caller logs it, Spring Boot for a runner failure and the
      // coordinator for a failed grant callback. This line names the step and the term.
      log.error(
          "Core leader boot work: BYOD reconciliation failed (term {}); not retried in this"
              + " process: {}",
          grantTerm,
          e.toString());
      throw e;
    }
    count(BootStep.BYOD, BootOutcome.COMPLETED);
    log.info("Core leader boot work: BYOD reconciliation completed (term {})", grantTerm);
  }

  private void count(BootStep step, BootOutcome outcome) {
    Counter.builder(BOOT_WORK_METER)
        .description("Core leader boot-time work steps by outcome")
        .tag("step", step.tagValue())
        .tag("outcome", outcome.tagValue())
        .register(meterRegistry)
        .increment();
  }

  private static void logConnectWait(int found, int expected, long waitedSeconds) {
    if (found < expected) {
      log.warn(
          "Timed out waiting for Connect instances ({}/{}) after {}s, proceeding with available",
          found,
          expected,
          waitedSeconds);
      return;
    }
    log.info("All Connect instances ready ({}/{}) after {}s", found, expected, waitedSeconds);
  }

  /** The boot-time work steps, as the {@code step} tag of {@value #BOOT_WORK_METER}. */
  private enum BootStep {
    BYOD,
    AUTO_START;

    String tagValue() {
      return name().toLowerCase(Locale.ROOT);
    }
  }

  /** How a step ended, as the {@code outcome} tag of {@value #BOOT_WORK_METER}. */
  private enum BootOutcome {
    COMPLETED,
    FAILED,
    SKIPPED,
    ABORTED,
    /** At least one socket attempt succeeded and at least one failed. */
    PARTIAL;

    String tagValue() {
      return name().toLowerCase(Locale.ROOT);
    }
  }

  /** Where auto-start is; only a run still waiting for Connect workers is interrupted on revoke. */
  private sealed interface AutoStartPhase {
    record NotStarted() implements AutoStartPhase {}

    record WaitingForConnect(Thread thread) implements AutoStartPhase {}

    record Publishing() implements AutoStartPhase {}

    record Finished() implements AutoStartPhase {}
  }
}
