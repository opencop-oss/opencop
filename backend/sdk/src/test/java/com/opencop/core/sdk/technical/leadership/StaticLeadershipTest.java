// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.assertTimeout;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

class StaticLeadershipTest {

  private final SimpleMeterRegistry registry = new SimpleMeterRegistry();
  private final MutableClock clock = new MutableClock(Instant.parse("2026-09-23T12:00:00Z"));
  private final StaticLeadership coordinator =
      new StaticLeadership(new LeadershipRole("core"), registry, clock);

  @AfterEach
  void stopCoordinator() {
    coordinator.stop();
    coordinator.destroy();
  }

  @Test
  void state_beforeStart_isWaitingAndNotLeader() {
    assertThat(coordinator.state()).isEqualTo(LeadershipState.WAITING);
    assertThat(coordinator.isLeader()).isFalse();
    assertThat(coordinator.term()).isZero();
    assertThat(coordinator.isRunning()).isFalse();
  }

  @Test
  void start_withRegisteredListener_deliversOneFirstGrantBeforeReturning() {
    var grants = new CopyOnWriteArrayList<LeadershipGrant>();
    coordinator.addListener(
        new LeadershipListener() {
          @Override
          public void onGranted(LeadershipGrant grant) {
            sleep(Duration.ofMillis(200));
            grants.add(grant);
          }

          @Override
          public void onRevoked(LeadershipRevocation revocation) {
            // Not under test.
          }
        });

    coordinator.start();

    assertThat(grants).hasSize(1);
    assertThat(grants.getFirst().term()).isEqualTo(1);
    assertThat(coordinator.isLeader()).isTrue();
    assertThat(coordinator.term()).isEqualTo(1);
    assertThat(coordinator.isRunning()).isTrue();
  }

  @Test
  void start_whenListenerThrows_failsWithListenerCause() {
    var failure = new IllegalStateException("listener boom");
    var recorder = new RecordingLeadershipListener();
    coordinator.addListener(
        new LeadershipListener() {
          @Override
          public void onGranted(LeadershipGrant grant) {
            throw failure;
          }

          @Override
          public void onRevoked(LeadershipRevocation revocation) {
            // Not under test.
          }
        });
    coordinator.addListener(recorder);

    assertThatThrownBy(coordinator::start)
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("role=core")
        .cause()
        .isSameAs(failure);

    assertThat(coordinator.state()).isEqualTo(LeadershipState.CLOSED);
    assertThat(coordinator.isLeader()).isFalse();
    assertThat(coordinator.isRunning()).isFalse();
    // The other listener still received the grant, and a delivered grant still gets its revoke.
    assertThat(recorder.nextGrant().term()).isEqualTo(1);
    assertThat(recorder.nextRevocation().reason()).isEqualTo(LeadershipRevocation.Reason.SHUTDOWN);
    // The events executor was already released, so stop() has nothing to wait for.
    assertTimeout(Duration.ofMillis(500), () -> coordinator.stop());
  }

  @Test
  void start_whenListenerThrowsAnError_stillDeliversToLaterListenersAndFails() {
    var error = new AssertionError("listener assertion");
    var recorder = new RecordingLeadershipListener();
    coordinator.addListener(
        new LeadershipListener() {
          @Override
          public void onGranted(LeadershipGrant grant) {
            throw error;
          }

          @Override
          public void onRevoked(LeadershipRevocation revocation) {
            // Not under test.
          }
        });
    coordinator.addListener(recorder);

    assertThatThrownBy(coordinator::start)
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("role=core")
        .cause()
        .isSameAs(error);

    // The Error did not escape the delivery loop: the next listener still got the grant, and its
    // revoke followed.
    assertThat(recorder.nextGrant().term()).isEqualTo(1);
    assertThat(recorder.nextRevocation().reason()).isEqualTo(LeadershipRevocation.Reason.SHUTDOWN);
  }

  @Test
  void isPauseable_isFalse() {
    assertThat(coordinator.isPauseable()).isFalse();
  }

  @Test
  void addListener_afterStart_replaysOriginalGrantToNewListenerOnly() {
    var first = new RecordingLeadershipListener();
    var second = new RecordingLeadershipListener();
    coordinator.addListener(first);
    coordinator.start();
    var original = first.nextGrant();

    coordinator.addListener(second);
    coordinator.addListener(second); // registered once by identity; no second replay

    assertThat(second.nextGrant()).isSameAs(original);
    second.assertQuietFor(Duration.ofMillis(200));
    first.assertQuietFor(Duration.ofMillis(100));
  }

  @Test
  void addListener_afterStart_whenTheReplayFails_logsItAndKeepsLeading() {
    coordinator.start();
    var logger = (Logger) LoggerFactory.getLogger(AbstractLeadershipCoordinator.class);
    var appender = new ListAppender<ILoggingEvent>();
    appender.list = new CopyOnWriteArrayList<>();
    appender.start();
    logger.addAppender(appender);
    try {
      // Registered after start: the replay is asynchronous, so its failure cannot fail startup.
      coordinator.addListener(
          new LeadershipListener() {
            @Override
            public void onGranted(LeadershipGrant grant) {
              throw new IllegalStateException("late listener failed");
            }

            @Override
            public void onRevoked(LeadershipRevocation revocation) {
              // Not under test.
            }
          });

      await()
          .atMost(Duration.ofSeconds(5))
          .until(
              () ->
                  appender.list.stream()
                      .anyMatch(
                          event ->
                              event.getLevel() == Level.ERROR
                                  && event.getThrowableProxy() != null
                                  && "late listener failed"
                                      .equals(event.getThrowableProxy().getMessage())));
      assertThat(coordinator.isLeader()).isTrue();
      assertThat(coordinator.term()).isEqualTo(1);
    } finally {
      logger.detachAppender(appender);
      appender.stop();
    }
  }

  @Test
  void stop_whenARevokeListenerBlocks_returnsAfterTheListenerWait() {
    var gate = new CountDownLatch(1);
    coordinator.addListener(
        new LeadershipListener() {
          @Override
          public void onGranted(LeadershipGrant grant) {
            // Not under test.
          }

          @Override
          public void onRevoked(LeadershipRevocation revocation) {
            try {
              gate.await();
            } catch (InterruptedException _) {
              Thread.currentThread().interrupt();
            }
          }
        });
    coordinator.start();
    var logger = (Logger) LoggerFactory.getLogger(AbstractLeadershipCoordinator.class);
    var appender = new ListAppender<ILoggingEvent>();
    appender.list = new CopyOnWriteArrayList<>();
    appender.start();
    logger.addAppender(appender);
    try {
      var started = System.nanoTime();

      // LISTENER_SHUTDOWN_WAIT plus the events thread's termination wait; never the blocked call.
      assertTimeoutPreemptively(Duration.ofSeconds(9), () -> coordinator.stop());

      assertThat(Duration.ofNanos(System.nanoTime() - started))
          .isGreaterThanOrEqualTo(
              AbstractLeadershipCoordinator.LISTENER_SHUTDOWN_WAIT.minusMillis(100));
      assertThat(appender.list)
          .extracting(ILoggingEvent::getFormattedMessage)
          .anyMatch(message -> message.contains("did not finish the shutdown revoke"));
      assertThat(coordinator.state()).isEqualTo(LeadershipState.CLOSED);
    } finally {
      gate.countDown();
      logger.detachAppender(appender);
      appender.stop();
    }
  }

  @Test
  void listeners_receiveGrantThenRevokeInRegistrationOrder() {
    var calls = new CopyOnWriteArrayList<String>();
    coordinator.addListener(appending("a", calls));
    coordinator.addListener(appending("b", calls));

    coordinator.start();
    coordinator.stop();

    assertThat(calls).containsExactly("a:grant", "b:grant", "a:revoke", "b:revoke");
  }

  @Test
  void stop_afterGrant_revokesWithShutdownAndReportsClosed() {
    var recorder = new RecordingLeadershipListener();
    coordinator.addListener(recorder);
    coordinator.start();
    recorder.nextGrant();

    coordinator.stop();

    var revocation = recorder.nextRevocation();
    assertThat(revocation.term()).isEqualTo(1);
    assertThat(revocation.reason()).isEqualTo(LeadershipRevocation.Reason.SHUTDOWN);
    assertThat(coordinator.isLeader()).isFalse();
    assertThat(coordinator.state()).isEqualTo(LeadershipState.CLOSED);
    assertThat(coordinator.isRunning()).isFalse();
  }

  @Test
  void start_recordsLeadingGaugeAndStaticGrantTransition() {
    coordinator.start();

    assertThat(
            registry
                .get(LeadershipMetrics.LEADING)
                .tags("role", "core", "mode", "static")
                .gauge()
                .value())
        .isEqualTo(1.0);
    assertThat(
            registry
                .get(LeadershipMetrics.TRANSITIONS)
                .tags("to", "leading", "reason", "static_grant", "role", "core", "mode", "static")
                .counter()
                .count())
        .isEqualTo(1.0);
    assertThat(registry.get(LeadershipMetrics.TERM).gauge().value()).isEqualTo(1.0);
    assertThat(registry.get(LeadershipMetrics.WAITING_SECONDS).gauge().value()).isZero();
  }

  @Test
  void getPhase_startsAfterWebServerAndKafkaListenersAndStopsBeforeThem() {
    assertThat(coordinator.getPhase())
        .isGreaterThan(Integer.MAX_VALUE - 100)
        .isLessThan(Integer.MAX_VALUE);
  }

  private static LeadershipListener appending(String name, List<String> calls) {
    return new LeadershipListener() {
      @Override
      public void onGranted(LeadershipGrant grant) {
        calls.add(name + ":grant");
      }

      @Override
      public void onRevoked(LeadershipRevocation revocation) {
        calls.add(name + ":revoke");
      }
    };
  }

  private static void sleep(Duration duration) {
    try {
      Thread.sleep(duration);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException(e);
    }
  }
}
