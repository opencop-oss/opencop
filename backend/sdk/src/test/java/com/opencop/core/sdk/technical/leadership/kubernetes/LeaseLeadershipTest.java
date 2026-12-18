// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.sdk.technical.leadership.LeadershipGrant;
import com.opencop.core.sdk.technical.leadership.LeadershipListener;
import com.opencop.core.sdk.technical.leadership.LeadershipMetrics;
import com.opencop.core.sdk.technical.leadership.LeadershipProperties;
import com.opencop.core.sdk.technical.leadership.LeadershipRevocation;
import com.opencop.core.sdk.technical.leadership.LeadershipRole;
import com.opencop.core.sdk.technical.leadership.LeadershipState;
import com.opencop.core.sdk.technical.leadership.MutableClock;
import com.opencop.core.sdk.technical.leadership.RecordingLeadershipListener;
import io.fabric8.kubernetes.client.KubernetesClientException;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.net.ConnectException;
import java.net.URI;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

/**
 * The contention loop and state machine over {@link FakeElectorTermFactory}. Settings: lease 3 s,
 * renew 2 s, retry 100 ms, back-off 10 ms, so the watchdog window is 10.2 s and a leading term is
 * revoked once its last renewal is more than 2 s of {@link MutableClock} time old; the loop polls
 * every 100 ms of real time. Any test that advances the clock by more than 2 s while leading must
 * {@code renew()} the term first unless it tests the stall.
 */
class LeaseLeadershipTest {

  private static final Duration QUIET = Duration.ofMillis(300);

  private final SimpleMeterRegistry registry = new SimpleMeterRegistry();
  private final MutableClock clock = new MutableClock(Instant.parse("2026-09-23T12:00:00Z"));
  private final AtomicInteger sequence = new AtomicInteger();
  private final FakeElectorTermFactory terms = new FakeElectorTermFactory(clock, sequence);
  private final RecordingLeadershipListener listener = new RecordingLeadershipListener();
  private final LeaseLeadership coordinator =
      new LeaseLeadership(
          new LeadershipRole("core"),
          new LeadershipProperties.Kubernetes(
              "opencop-core-leader",
              "test",
              Path.of("/unused"),
              URI.create("https://kubernetes.default.svc"),
              Duration.ofSeconds(3),
              Duration.ofSeconds(2),
              Duration.ofMillis(100),
              Duration.ofMillis(10)),
          terms,
          "self",
          registry,
          clock);

  @AfterEach
  void stopCoordinator() {
    coordinator.stop();
    coordinator.destroy();
  }

  @Test
  void start_returnsImmediatelyInWaitingWithoutGranting() {
    coordinator.addListener(listener);

    coordinator.start();

    assertThat(coordinator.state()).isEqualTo(LeadershipState.WAITING);
    assertThat(coordinator.isRunning()).isTrue();
    terms.nextTerm();
    assertThat(coordinator.isLeader()).isFalse();
    assertThat(coordinator.term()).isZero();
    listener.assertQuietFor(QUIET);
  }

  @Test
  void firstAcquisition_setsLeadingAndDeliversTheFirstGrant() {
    coordinator.addListener(listener);
    coordinator.start();

    terms.nextTerm().grant();

    var grant = listener.nextGrant();
    assertThat(grant.term()).isEqualTo(1);
    assertThat(coordinator.isLeader()).isTrue();
    assertThat(coordinator.term()).isEqualTo(1);
    assertThat(coordinator.state()).isEqualTo(LeadershipState.LEADING);
  }

  @Test
  void stopCallback_clearsLeaderBeforeListenersRun() throws InterruptedException {
    var release = new CountDownLatch(1);
    coordinator.addListener(blockingOnRevoke(release));
    coordinator.addListener(listener);
    coordinator.start();
    var term = terms.nextTerm();
    term.grant();
    listener.nextGrant();

    try {
      term.lose();

      // The state changed synchronously on this thread; the revoke is still queued behind the
      // blocked listener.
      assertThat(coordinator.isLeader()).isFalse();
      listener.assertQuietFor(QUIET);
    } finally {
      release.countDown();
    }

    assertThat(listener.nextRevocation().reason())
        .isEqualTo(LeadershipRevocation.Reason.RENEWAL_FAILED);
  }

  @Test
  void loss_afterBackoff_reacquiresWithSecondTermThatIsNotFirstGrant() {
    coordinator.addListener(listener);
    coordinator.start();
    var first = terms.nextTerm();
    first.grant();
    assertThat(listener.nextGrant().term()).isEqualTo(1);

    first.lose();

    var revocation = listener.nextRevocation();
    assertThat(revocation.term()).isEqualTo(1);
    assertThat(revocation.reason()).isEqualTo(LeadershipRevocation.Reason.RENEWAL_FAILED);
    var second = terms.nextTerm();
    second.grant();
    var grant = listener.nextGrant();
    assertThat(grant.term()).isEqualTo(2);
    assertThat(transitions("leading", "acquired")).isEqualTo(2);
    assertThat(transitions("lost", "renewal_failed")).isEqualTo(1);
    assertThat(transitions("waiting", "backoff_elapsed")).isEqualTo(1);
  }

  @Test
  void preflightLeaseMissing_staysWaitingRetriesAndNeverStartsTerm() {
    terms.scriptPreflight(LeasePreflight.Outcome.LEASE_MISSING);
    terms.scriptPreflight(LeasePreflight.Outcome.LEASE_MISSING);
    coordinator.addListener(listener);

    coordinator.start();

    terms.nextTerm();
    assertThat(terms.preflightCalls()).isEqualTo(3);
    assertThat(count(LeaseMetrics.PREFLIGHT_FAILURES, "reason", "lease_missing")).isEqualTo(2);
    assertThat(coordinator.state()).isEqualTo(LeadershipState.WAITING);
    listener.assertQuietFor(QUIET);
  }

  @Test
  void preflightApiError_isLoggedAtErrorWithItsCause() {
    var logger = (Logger) LoggerFactory.getLogger(LeaseLeadership.class.getName());
    var appender = new ListAppender<ILoggingEvent>();
    appender.list = new CopyOnWriteArrayList<>();
    appender.start();
    logger.addAppender(appender);
    try {
      var cause =
          new KubernetesClientException(
              "Operation: [get] failed.", new ConnectException("Connection refused"));
      terms.scriptPreflight(
          new LeasePreflight.Result(
              LeasePreflight.Outcome.API_ERROR,
              "no HTTP response: ConnectException: Connection refused",
              cause));

      coordinator.start();

      terms.nextTerm();
      assertThat(errors(appender))
          .singleElement()
          .satisfies(
              error -> {
                assertThat(error.getFormattedMessage())
                    .contains("no HTTP response: ConnectException");
                assertThat(error.getThrowableProxy()).isNotNull();
                assertThat(error.getThrowableProxy().getClassName())
                    .isEqualTo(KubernetesClientException.class.getName());
              });
    } finally {
      logger.detachAppender(appender);
      appender.stop();
    }
  }

  @Test
  void preflightConflict_isLoggedAtInfoAndContendsAfterBackoff() {
    var logger = (Logger) LoggerFactory.getLogger(LeaseLeadership.class.getName());
    var appender = new ListAppender<ILoggingEvent>();
    appender.list = new CopyOnWriteArrayList<>();
    appender.start();
    logger.addAppender(appender);
    try {
      terms.scriptPreflight(LeasePreflight.Outcome.CONFLICT);

      coordinator.start();

      terms.nextTerm();
      assertThat(errors(appender)).isEmpty();
      assertThat(appender.list)
          .filteredOn(event -> event.getFormattedMessage().contains("opencop-core-leader was"))
          .singleElement()
          .extracting(ILoggingEvent::getLevel)
          .isEqualTo(Level.INFO);
      assertThat(appender.list)
          .extracting(ILoggingEvent::getFormattedMessage)
          .noneMatch(message -> message.contains("usable again"));
      assertThat(count(LeaseMetrics.PREFLIGHT_FAILURES, "reason", "conflict")).isEqualTo(1);
    } finally {
      logger.detachAppender(appender);
      appender.stop();
    }
  }

  @Test
  void contentionError_isLoggedAtErrorAtMostOnceAMinutePerErrorType() {
    var logger = (Logger) LoggerFactory.getLogger(LeaseLeadership.class.getName());
    var appender = new ListAppender<ILoggingEvent>();
    appender.list = new CopyOnWriteArrayList<>();
    appender.start();
    logger.addAppender(appender);
    try {
      terms.failPreflightWith(new IllegalStateException("scripted contention failure"));
      coordinator.start();

      // Retried every 10 ms back-off, logged at ERROR once.
      await().atMost(Duration.ofSeconds(5)).until(() -> terms.preflightCalls() >= 5);
      assertThat(errors(appender)).hasSize(1);

      clock.advance(Duration.ofSeconds(61));
      await().atMost(Duration.ofSeconds(5)).until(() -> errors(appender).size() == 2);

      // A different error type is logged at once.
      terms.failPreflightWith(new IllegalArgumentException("another contention failure"));
      await().atMost(Duration.ofSeconds(5)).until(() -> errors(appender).size() == 3);
      var calls = terms.preflightCalls();
      await().atMost(Duration.ofSeconds(5)).until(() -> terms.preflightCalls() >= calls + 5);
      assertThat(errors(appender)).hasSize(3);
      assertThat(errors(appender))
          .extracting(ILoggingEvent::getFormattedMessage)
          .allMatch(message -> message.startsWith("Leadership contention error for role=core"));

      terms.failPreflightWith(null);
      terms.nextTerm();
    } finally {
      logger.detachAppender(appender);
      appender.stop();
    }
  }

  @Test
  void watchdog_whenTermMakesNoProgress_abandonsCancelsAndStartsNewTerm() {
    coordinator.start();
    var first = terms.nextTerm();

    clock.advance(Duration.ofSeconds(11));

    var second = terms.nextTerm();
    assertThat(first.cancelled()).isTrue();
    assertThat(second.cancelled()).isFalse();
    assertThat(count(LeaseMetrics.TERM_ABANDONED)).isEqualTo(1);
    assertThat(transitions("waiting", "watchdog")).isEqualTo(1);
    assertThat(terms.preflightCalls()).isEqualTo(2);
  }

  @Test
  void watchdog_whenFollowerTermKeepsReadingLease_neverAbandons() throws InterruptedException {
    coordinator.start();
    var first = terms.nextTerm();

    for (var round = 0; round < 3; round++) {
      clock.advance(Duration.ofSeconds(5));
      first.touch();
      Thread.sleep(QUIET);
    }

    terms.assertNoTermFor(QUIET);
    assertThat(first.cancelled()).isFalse();
    assertThat(count(LeaseMetrics.TERM_ABANDONED)).isZero();
  }

  @Test
  void watchdog_whenLeadingTermStopsRenewing_revokesLocallyAndStartsNewTerm() {
    coordinator.addListener(listener);
    coordinator.start();
    var first = terms.nextTerm();
    first.grant();
    listener.nextGrant();

    first.hang();
    clock.advance(Duration.ofMillis(2_500));

    await().atMost(Duration.ofSeconds(5)).until(() -> !coordinator.isLeader());
    assertThat(listener.nextRevocation().reason())
        .isEqualTo(LeadershipRevocation.Reason.RENEWAL_FAILED);
    var second = terms.nextTerm();
    assertThat(first.cancelled()).isTrue();
    assertThat(count(LeaseMetrics.TERM_ABANDONED)).isEqualTo(1);
    assertThat(transitions("lost", "renewal_stalled")).isEqualTo(1);
    assertThat(transitions("lost", "renewal_failed")).isZero();
    assertThat(terms.preflightCalls()).isEqualTo(2);
    assertThat(second.cancelled()).isFalse();
    listener.assertQuietFor(QUIET);
  }

  @Test
  void watchdog_whenLeaderReadsButNoRenewalSucceeds_revokesOncePastTheRenewDeadline()
      throws InterruptedException {
    coordinator.addListener(listener);
    coordinator.start();
    var first = terms.nextTerm();
    first.grant();
    listener.nextGrant();

    // The elector keeps reading the Lease (a read-based rule would stay quiet), but every write
    // fails, so the last renewal ages.
    for (var round = 0; round < 4; round++) {
      clock.advance(Duration.ofMillis(500));
      first.touch();
      Thread.sleep(QUIET);
    }
    // Exactly at the renew deadline after several polls: still leading.
    assertThat(coordinator.isLeader()).isTrue();

    clock.advance(Duration.ofMillis(1));
    first.touch();

    // Past the deadline: revoked at the next poll (every 100 ms).
    await().atMost(Duration.ofSeconds(1)).until(() -> !coordinator.isLeader());
    assertThat(listener.nextRevocation().reason())
        .isEqualTo(LeadershipRevocation.Reason.RENEWAL_FAILED);
    assertThat(transitions("lost", "renewal_stalled")).isEqualTo(1);
    var second = terms.nextTerm();
    assertThat(first.cancelled()).isTrue();
    assertThat(second.cancelled()).isFalse();
    assertThat(count(LeaseMetrics.TERM_ABANDONED)).isEqualTo(1);
  }

  @Test
  void watchdog_whenLeaderKeepsRenewing_neverRevokes() throws InterruptedException {
    coordinator.addListener(listener);
    coordinator.start();
    var first = terms.nextTerm();
    first.grant();
    listener.nextGrant();

    for (var round = 0; round < 4; round++) {
      clock.advance(Duration.ofSeconds(1));
      first.renew();
      Thread.sleep(QUIET);
    }

    assertThat(coordinator.state()).isEqualTo(LeadershipState.LEADING);
    listener.assertQuietFor(QUIET);
    terms.assertNoTermFor(Duration.ofMillis(100));
    assertThat(first.cancelled()).isFalse();
  }

  @Test
  void invalidRecord_whileLeading_revokesAtTheNextPollAndStartsNewTerm() {
    coordinator.addListener(listener);
    coordinator.start();
    var first = terms.nextTerm();
    first.grant();
    listener.nextGrant();

    // The renewal is fresh, so only the invalid record can end this term.
    first.invalidateRecord();

    await().atMost(Duration.ofSeconds(1)).until(() -> !coordinator.isLeader());
    assertThat(listener.nextRevocation().reason())
        .isEqualTo(LeadershipRevocation.Reason.RENEWAL_FAILED);
    var second = terms.nextTerm();
    assertThat(first.cancelled()).isTrue();
    assertThat(second.cancelled()).isFalse();
    assertThat(transitions("lost", "lease_record_invalid")).isEqualTo(1);
    assertThat(transitions("waiting", "backoff_elapsed")).isEqualTo(1);
    assertThat(count(LeaseMetrics.TERM_ABANDONED)).isEqualTo(1);
    assertThat(terms.preflightCalls()).isEqualTo(2);
  }

  @Test
  void invalidRecord_whileWaiting_abandonsTermWithoutWaitingForTheWatchdog() {
    coordinator.addListener(listener);
    coordinator.start();
    var first = terms.nextTerm();

    first.invalidateRecord();

    // Well inside the 10.2 s watchdog window of clock time, which never advances here.
    var second = terms.nextTerm();
    assertThat(first.cancelled()).isTrue();
    assertThat(second.cancelled()).isFalse();
    assertThat(transitions("waiting", "lease_record_invalid")).isEqualTo(1);
    assertThat(count(LeaseMetrics.TERM_ABANDONED)).isEqualTo(1);
    assertThat(coordinator.state()).isEqualTo(LeadershipState.WAITING);
    listener.assertQuietFor(QUIET);
  }

  @Test
  void callbacks_fromAbandonedTerm_areIgnored() {
    coordinator.addListener(listener);
    coordinator.start();
    var first = terms.nextTerm();
    clock.advance(Duration.ofSeconds(11));
    var second = terms.nextTerm();

    first.grant();

    assertThat(coordinator.state()).isEqualTo(LeadershipState.WAITING);
    listener.assertQuietFor(QUIET);

    second.grant();
    assertThat(listener.nextGrant().term()).isEqualTo(1);
    first.lose(); // the abandoned term's stop callback must not revoke the current term

    assertThat(coordinator.state()).isEqualTo(LeadershipState.LEADING);
    listener.assertQuietFor(QUIET);
  }

  @Test
  void termFailure_whileWaiting_startsNewTermAfterBackoff() {
    coordinator.addListener(listener);
    coordinator.start();
    var first = terms.nextTerm();

    first.fail(new IllegalStateException("scripted elector failure"));

    var second = terms.nextTerm();
    assertThat(second).isNotSameAs(first);
    assertThat(transitions("waiting", "term_failed")).isEqualTo(1);
    assertThat(coordinator.state()).isEqualTo(LeadershipState.WAITING);
    listener.assertQuietFor(QUIET);
  }

  @Test
  void stop_whileLeading_deliversShutdownRevokeBeforeReleasingTerm() {
    var revocations = new CopyOnWriteArrayList<LeadershipRevocation>();
    var revokeSequences = new CopyOnWriteArrayList<Integer>();
    coordinator.addListener(
        new LeadershipListener() {
          @Override
          public void onGranted(LeadershipGrant grant) {
            listener.onGranted(grant);
          }

          @Override
          public void onRevoked(LeadershipRevocation revocation) {
            revokeSequences.add(sequence.incrementAndGet());
            revocations.add(revocation);
          }
        });
    coordinator.start();
    var term = terms.nextTerm();
    term.grant();
    listener.nextGrant();

    coordinator.stop();

    assertThat(revocations)
        .singleElement()
        .extracting(LeadershipRevocation::reason)
        .isEqualTo(LeadershipRevocation.Reason.SHUTDOWN);
    assertThat(term.cancelled()).isTrue();
    assertThat(revokeSequences.getFirst()).isLessThan(term.cancelSequence());
    assertThat(terms.closed()).isTrue();
    assertThat(coordinator.state()).isEqualTo(LeadershipState.CLOSED);
    assertThat(coordinator.isLeader()).isFalse();
  }

  @Test
  void stop_whileLeading_releasesOnReleaseThreadWithoutInterruption() throws InterruptedException {
    coordinator.start();
    var term = terms.nextTerm();
    term.grant();
    // fabric8 makes its release call in a dependent stage of the term's future, and a thread
    // waiting
    // on that future can end up running such stages. The later-registered stage runs first and
    // holds the cancelling thread, so a waiting contention thread would take the release stage.
    var releaseThread = new AtomicReference<String>();
    var releaseInterrupted = new AtomicBoolean();
    term.completion()
        .whenComplete(
            (_, _) -> {
              releaseThread.set(Thread.currentThread().getName());
              releaseInterrupted.set(block(Duration.ofMillis(500))); // the Lease API call
            });
    term.completion().whenComplete((_, _) -> block(QUIET));
    Thread.sleep(QUIET); // the contention thread re-enters its timed wait after both stages exist

    coordinator.stop();

    assertThat(releaseThread).hasValue("leadership-release-core");
    assertThat(releaseInterrupted).isFalse();
  }

  @Test
  void stop_whenTheLeaseReleaseHangs_returnsAfterTheReleaseWait() {
    coordinator.start();
    var term = terms.nextTerm();
    term.grant();
    var gate = new CountDownLatch(1);
    term.blockCancelUntil(gate);
    var logger = (Logger) LoggerFactory.getLogger(LeaseLeadership.class.getName());
    var appender = new ListAppender<ILoggingEvent>();
    appender.list = new CopyOnWriteArrayList<>();
    appender.start();
    logger.addAppender(appender);
    try {
      var started = System.nanoTime();

      // RELEASE_WAIT, then at most the contention loop's join; never the hung call.
      assertTimeoutPreemptively(Duration.ofSeconds(8), () -> coordinator.stop());

      assertThat(Duration.ofNanos(System.nanoTime() - started))
          .isGreaterThanOrEqualTo(LeaseLeadership.RELEASE_WAIT.minusMillis(100));
      assertThat(appender.list)
          .extracting(ILoggingEvent::getFormattedMessage)
          .anyMatch(message -> message.contains("did not finish within"));
      assertThat(coordinator.state()).isEqualTo(LeadershipState.CLOSED);
    } finally {
      gate.countDown();
      logger.detachAppender(appender);
      appender.stop();
    }
  }

  @Test
  void termEndingWithoutStopCallback_whileLeading_revokesAndContendsAgain() {
    coordinator.addListener(listener);
    coordinator.start();
    var term = terms.nextTerm();
    term.grant();
    listener.nextGrant();

    term.endWithoutCallback();

    assertThat(listener.nextRevocation().reason())
        .isEqualTo(LeadershipRevocation.Reason.RENEWAL_FAILED);
    assertThat(transitions("lost", "renewal_failed")).isEqualTo(1);
    terms.nextTerm();
  }

  @Test
  void stop_whileWaiting_cancelsTermWithoutRevokeAndClosesClient() {
    coordinator.addListener(listener);
    coordinator.start();
    var term = terms.nextTerm();

    coordinator.stop();

    assertThat(term.cancelled()).isTrue();
    assertThat(terms.closed()).isTrue();
    assertThat(coordinator.state()).isEqualTo(LeadershipState.CLOSED);
    listener.assertQuietFor(QUIET);
    terms.assertNoTermFor(Duration.ofMillis(100));
  }

  @Test
  void addListener_whileLeading_replaysGrantOnlyToNewListener() {
    coordinator.addListener(listener);
    coordinator.start();
    terms.nextTerm().grant();
    var original = listener.nextGrant();
    var late = new RecordingLeadershipListener();

    coordinator.addListener(late);

    assertThat(late.nextGrant()).isSameAs(original);
    late.assertQuietFor(QUIET);
    listener.assertQuietFor(Duration.ofMillis(100));
  }

  @Test
  void waitingSecondsGauge_growsWhileNotLeadingAndResetsWhenLeading() {
    coordinator.start();
    var first = terms.nextTerm();

    clock.advance(Duration.ofMillis(1_500));
    assertThat(gauge(LeadershipMetrics.WAITING_SECONDS)).isEqualTo(1.5);
    assertThat(gauge(LeadershipMetrics.LEADING)).isZero();

    first.touch();
    first.grant();
    assertThat(gauge(LeadershipMetrics.WAITING_SECONDS)).isZero();
    assertThat(gauge(LeadershipMetrics.LEADING)).isEqualTo(1);
    assertThat(gauge(LeadershipMetrics.TERM)).isEqualTo(1);

    first.lose();
    clock.advance(Duration.ofMillis(500));
    assertThat(gauge(LeadershipMetrics.WAITING_SECONDS)).isEqualTo(0.5);
    assertThat(gauge(LeadershipMetrics.LEADING)).isZero();
  }

  @Test
  void leaseIdentity_prefersPodNameAndAppendsBootSuffix() {
    var bootId = UUID.fromString("1a2b3c4d-0000-4000-8000-000000000000");
    var role = new LeadershipRole("core");

    assertThat(LeaseLeadership.leaseIdentity(role, "opencop-core-7d9f", bootId))
        .isEqualTo("opencop-core-7d9f-1a2b3c4d");
    for (var podName : List.of("", "  ")) {
      assertThat(LeaseLeadership.leaseIdentity(role, podName, bootId))
          .endsWith("-1a2b3c4d")
          .isNotEqualTo("-1a2b3c4d");
    }
    assertThat(LeaseLeadership.leaseIdentity(role, null, bootId))
        .endsWith("-1a2b3c4d")
        .isNotBlank()
        .isNotEqualTo("-1a2b3c4d");
  }

  @Test
  void destroy_withoutStart_closesClient() {
    coordinator.destroy();

    assertThat(terms.closed()).isTrue();
    assertThat(coordinator.isRunning()).isFalse();
  }

  private LeadershipListener blockingOnRevoke(CountDownLatch release) {
    return new LeadershipListener() {
      @Override
      public void onGranted(LeadershipGrant grant) {
        // Not under test.
      }

      @Override
      public void onRevoked(LeadershipRevocation revocation) {
        try {
          if (!release.await(5, TimeUnit.SECONDS)) {
            throw new IllegalStateException("revoke latch was never released");
          }
        } catch (InterruptedException e) {
          Thread.currentThread().interrupt();
        }
      }
    };
  }

  /** Blocks like a remote call for {@code duration}; returns whether it was interrupted. */
  private static boolean block(Duration duration) {
    try {
      Thread.sleep(duration);
      return false;
    } catch (InterruptedException _) {
      Thread.currentThread().interrupt();
      return true;
    }
  }

  private static List<ILoggingEvent> errors(ListAppender<ILoggingEvent> appender) {
    return appender.list.stream().filter(event -> event.getLevel() == Level.ERROR).toList();
  }

  private double transitions(String to, String reason) {
    return count(LeadershipMetrics.TRANSITIONS, "to", to, "reason", reason);
  }

  private double count(String name, String... tags) {
    var counter =
        registry.find(name).tags("role", "core", "mode", "kubernetes").tags(tags).counter();
    return counter == null ? 0 : counter.count();
  }

  private double gauge(String name) {
    return registry.get(name).tags("role", "core", "mode", "kubernetes").gauge().value();
  }
}
