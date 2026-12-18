// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.leadership;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.ports.usecase.connection.byod.ByodReconciliation;
import com.opencop.core.api.general.ports.usecase.source.AutoStartResult;
import com.opencop.core.api.general.ports.usecase.source.DataSourceAutoStart;
import com.opencop.core.api.general.technical.config.CoreProperties;
import com.opencop.core.api.general.technical.config.DataSourceStartupCoordinator;
import com.opencop.core.api.general.technical.config.DataSourceStartupCoordinator.AutoStartStatus;
import com.opencop.core.sdk.model.connect.ConnectInstanceInfo;
import com.opencop.core.sdk.ports.gateway.api.ConnectInstanceResolver;
import com.opencop.core.sdk.technical.leadership.LeadershipCoordinator;
import com.opencop.core.sdk.technical.leadership.LeadershipGrant;
import com.opencop.core.sdk.technical.leadership.LeadershipListener;
import com.opencop.core.sdk.technical.leadership.LeadershipRevocation;
import com.opencop.core.sdk.technical.leadership.LeadershipRole;
import com.opencop.core.sdk.technical.leadership.RecordingLeadershipListener;
import com.opencop.core.sdk.technical.leadership.ScriptedLeadership;
import com.opencop.core.sdk.technical.leadership.StaticLeadership;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.dao.DataAccessResourceFailureException;

class LeaderStartupWorkTest {

  private final ByodReconciliation byod = mock(ByodReconciliation.class);
  private final DataSourceAutoStart autoStartService = mock(DataSourceAutoStart.class);
  private final ConnectInstanceResolver resolver = mock(ConnectInstanceResolver.class);
  private final CoreProperties.AutoStart autoStart = new CoreProperties.AutoStart();
  private final DataSourceStartupCoordinator startup = new DataSourceStartupCoordinator();
  private final ScriptedLeadership leadership = new ScriptedLeadership("core");
  private final RecordingLeadershipListener delivered = new RecordingLeadershipListener();
  private final SimpleMeterRegistry registry = new SimpleMeterRegistry();
  private LeaderStartupWork work;

  @BeforeEach
  void setUp() {
    autoStart.setExpectedConnectInstances(1);
    autoStart.setConnectReadyTimeoutSeconds(1);
    when(autoStartService.autoStartEnabledDataSources(any()))
        .thenReturn(new AutoStartResult(1, 0, 1));
    work = work(startup, leadership);
    leadership.addListener(work);
    // Registered second, so each event it records was already handled by the work above.
    leadership.addListener(delivered);
  }

  @AfterEach
  void tearDown() {
    leadership.destroy();
    registry.close();
  }

  @Test
  void onGranted_firstGrantDiscoversWaitsAndPublishesOnce() {
    work.applicationRunnersFinished();
    var routable = List.of(connectInfo("connect-new"));
    when(resolver.getRoutableInstancesForStartup(any(), eq(1))).thenReturn(routable);
    var statusWhenByodRan = new AtomicReference<AutoStartStatus>();
    doAnswer(
            _ -> {
              statusWhenByodRan.set(startup.autoStartStatus());
              return null;
            })
        .when(byod)
        .reconcile();

    leadership.grantNextTerm();

    awaitStatus(startup, AutoStartStatus.COMPLETED);
    var inOrder = inOrder(resolver, autoStartService);
    inOrder.verify(resolver).getRoutableInstancesForStartup(any(), eq(1));
    inOrder.verify(autoStartService).autoStartEnabledDataSources(routable);
    verify(resolver, never()).getRoutableInstances(any());
    verify(resolver, never()).getRoutableInstancesForCurrentRegistry(any());
    verify(byod).reconcile();
    // Auto-start was begun before BYOD reconciliation ran.
    assertThat(statusWhenByodRan.get()).isNotEqualTo(AutoStartStatus.PENDING);
    assertThat(bootWork("byod", "completed")).isEqualTo(1);
    assertThat(bootWork("auto_start", "completed")).isEqualTo(1);
  }

  @ParameterizedTest
  @MethodSource("autoStartResultCases")
  void onGranted_whenResultCountsSelectOutcome_reportsItAndNeverRepeats(
      AutoStartResult result, AutoStartStatus expectedStatus, String expectedOutcome) {
    work.applicationRunnersFinished();
    var routable = List.of(connectInfo("connect-new"));
    when(resolver.getRoutableInstancesForStartup(any(), eq(1))).thenReturn(routable);
    when(autoStartService.autoStartEnabledDataSources(routable)).thenReturn(result);

    leadership.grantNextTerm();

    awaitStatus(startup, expectedStatus);
    assertThat(startup.isAutoStartResolved()).isTrue();
    await()
        .atMost(Duration.ofSeconds(5))
        .untilAsserted(() -> assertThat(bootWork("byod", "completed")).isEqualTo(1));
    assertAutoStartOutcome(expectedOutcome);
    verify(autoStartService).autoStartEnabledDataSources(routable);
    verify(resolver).getRoutableInstancesForStartup(any(), eq(1));
    verify(byod).reconcile();

    if (expectedOutcome.equals("partial") || expectedOutcome.equals("failed")) {
      assertThat(delivered.nextGrant().term()).isEqualTo(1);
      leadership.revokeCurrentTerm();
      delivered.nextRevocation();
      leadership.grantNextTerm();

      assertThat(delivered.nextGrant().term()).isEqualTo(2);
      verify(autoStartService).autoStartEnabledDataSources(routable);
      verify(resolver).getRoutableInstancesForStartup(any(), eq(1));
      verify(byod).reconcile();
    }
  }

  @Test
  void onGranted_whenPartial_countsBeforePublishingTerminalStatus() {
    var countAtPublication = new AtomicReference<Double>();
    var observingStartup =
        new DataSourceStartupCoordinator() {
          @Override
          public void autoStartPartial() {
            countAtPublication.set(bootWork("auto_start", "partial"));
            super.autoStartPartial();
          }
        };
    var reportingLeadership = new ScriptedLeadership("core");
    var reportingWork = work(observingStartup, reportingLeadership);
    var routable = List.of(connectInfo("connect-new"));
    when(resolver.getRoutableInstancesForStartup(any(), eq(1))).thenReturn(routable);
    when(autoStartService.autoStartEnabledDataSources(routable))
        .thenReturn(new AutoStartResult(1, 1, 2));
    reportingLeadership.addListener(reportingWork);

    try {
      reportingWork.applicationRunnersFinished();

      reportingLeadership.grantNextTerm();

      awaitStatus(observingStartup, AutoStartStatus.PARTIAL);
      assertThat(countAtPublication.get()).isEqualTo(1.0);
    } finally {
      reportingLeadership.destroy();
    }
  }

  @Test
  void onGranted_severalExpectedWorkers_waitsForAllRouteFreshWorkers() {
    work.applicationRunnersFinished();
    autoStart.setExpectedConnectInstances(2);
    var workers = List.of(connectInfo("connect-a"), connectInfo("connect-b"));
    when(resolver.getRoutableInstancesForStartup(any(), eq(2))).thenReturn(workers);

    leadership.grantNextTerm();

    awaitStatus(startup, AutoStartStatus.COMPLETED);
    verify(autoStartService).autoStartEnabledDataSources(workers);
    verify(resolver).getRoutableInstancesForStartup(any(), eq(2));
    verify(resolver, never()).getRoutableInstancesForCurrentRegistry(any());
  }

  @Test
  void onGranted_autoStartDisabled_marksSkippedAndStillReconciles() {
    work.applicationRunnersFinished();
    autoStart.setEnabled(false);

    leadership.grantNextTerm();

    assertThat(startup.autoStartStatus()).isEqualTo(AutoStartStatus.SKIPPED);
    verifyNoInteractions(autoStartService, resolver);
    verify(byod).reconcile();
    assertThat(bootWork("auto_start", "skipped")).isEqualTo(1);
  }

  @Test
  void onGranted_whenAutoStartThrows_marksFailed() {
    work.applicationRunnersFinished();
    var routable = List.of(connectInfo("connect-new"));
    when(resolver.getRoutableInstancesForStartup(any(), eq(1))).thenReturn(routable);
    doThrow(new IllegalStateException("boom"))
        .when(autoStartService)
        .autoStartEnabledDataSources(routable);

    leadership.grantNextTerm();

    awaitStatus(startup, AutoStartStatus.FAILED);
    assertThat(bootWork("auto_start", "failed")).isEqualTo(1);
  }

  @Test
  void onGranted_laterGrant_runsNoBootWork() {
    work.applicationRunnersFinished();
    var routable = List.of(connectInfo("connect-new"));
    when(resolver.getRoutableInstancesForStartup(any(), eq(1))).thenReturn(routable);
    leadership.grantNextTerm();
    awaitStatus(startup, AutoStartStatus.COMPLETED);
    delivered.nextGrant();

    leadership.revokeCurrentTerm();
    delivered.nextRevocation();
    leadership.grantNextTerm();

    assertThat(delivered.nextGrant().term()).isEqualTo(2);
    verify(byod).reconcile();
    verify(resolver).getRoutableInstancesForStartup(any(), eq(1));
    verify(autoStartService).autoStartEnabledDataSources(routable);
    assertThat(startup.autoStartStatus()).isEqualTo(AutoStartStatus.COMPLETED);
  }

  @Test
  void onGranted_laterGrantAfterFailedAttempt_runsNoBootWork() {
    work.applicationRunnersFinished();
    var failure = new IllegalStateException("kafka unavailable");
    doThrow(failure).when(byod).reconcile();
    var routable = List.of(connectInfo("connect-new"));
    when(resolver.getRoutableInstancesForStartup(any(), eq(1))).thenReturn(routable);
    assertThat(ScriptedLeadership.awaitDelivery(leadership.grantNextTermAsync()))
        .containsExactly(failure);
    awaitStatus(startup, AutoStartStatus.COMPLETED);
    delivered.nextGrant();

    leadership.revokeCurrentTerm();
    delivered.nextRevocation();
    leadership.grantNextTerm();

    // Attempted, not succeeded: the failed attempt is not retried under term 2.
    assertThat(delivered.nextGrant().term()).isEqualTo(2);
    verify(byod).reconcile();
    verify(resolver).getRoutableInstancesForStartup(any(), eq(1));
    verify(autoStartService).autoStartEnabledDataSources(routable);
  }

  @Test
  void onGranted_whenConnectWaitFailsWhileLeading_marksFailed() {
    work.applicationRunnersFinished();
    when(resolver.getRoutableInstancesForStartup(any(), eq(1)))
        .thenThrow(new DataAccessResourceFailureException("postgres unavailable"));

    leadership.grantNextTerm();

    awaitStatus(startup, AutoStartStatus.FAILED);
    verify(autoStartService, never()).autoStartEnabledDataSources(any());
  }

  @Test
  void onGranted_whenByodReconciliationFails_autoStartCompletesAndFailurePropagates() {
    work.applicationRunnersFinished();
    var failure = new IllegalStateException("kafka unavailable");
    doThrow(failure).when(byod).reconcile();
    when(resolver.getRoutableInstancesForStartup(any(), eq(1)))
        .thenReturn(List.of(connectInfo("connect-new")));

    assertThat(ScriptedLeadership.awaitDelivery(leadership.grantNextTermAsync()))
        .containsExactly(failure);

    awaitStatus(startup, AutoStartStatus.COMPLETED);
    assertThat(bootWork("byod", "failed")).isEqualTo(1);
    assertThat(bootWork("byod", "completed")).isZero();
  }

  @Test
  void onRevoked_beforeAutoStartBegins_abortsWithoutDiscoveryOrPublishing() {
    var revokingLeadership = new ScriptedLeadership("core");
    var revokingStartup =
        new DataSourceStartupCoordinator() {
          @Override
          public void autoStartStarted() {
            super.autoStartStarted();
            // Lands after the work was claimed and before auto-start's thread starts.
            revokingLeadership.revokeCurrentTerm();
          }
        };
    var revokingWork = work(revokingStartup, revokingLeadership);
    revokingLeadership.addListener(revokingWork);

    try {
      revokingWork.applicationRunnersFinished();

      revokingLeadership.grantNextTerm();

      assertThat(revokingStartup.autoStartStatus()).isEqualTo(AutoStartStatus.ABORTED);
      assertAutoStartOutcome("aborted");
      verifyNoInteractions(resolver, autoStartService);
    } finally {
      revokingLeadership.destroy();
    }
  }

  @Test
  void onRevoked_duringConnectWait_interruptsAndRecordsAbortedWithoutPublishing() throws Exception {
    work.applicationRunnersFinished();
    var waiting = new CountDownLatch(1);
    when(resolver.getRoutableInstancesForStartup(any(), eq(1)))
        .thenAnswer(_ -> blockUntilInterrupted(waiting));
    leadership.grantNextTerm();
    assertThat(waiting.await(5, TimeUnit.SECONDS)).isTrue();

    leadership.revokeCurrentTerm();

    awaitStatus(startup, AutoStartStatus.ABORTED);
    verify(autoStartService, never()).autoStartEnabledDataSources(any());
    assertThat(bootWork("auto_start", "aborted")).isEqualTo(1);
    assertThat(bootWork("auto_start", "completed")).isZero();
  }

  @Test
  void onRevoked_whenConnectWaitSwallowsInterrupt_abortsOnLeadershipRecheck() throws Exception {
    work.applicationRunnersFinished();
    var waiting = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    when(resolver.getRoutableInstancesForStartup(any(), eq(1)))
        .thenAnswer(
            _ -> {
              waiting.countDown();
              awaitSwallowingInterrupts(release);
              return List.of(connectInfo("connect-new"));
            });
    leadership.grantNextTerm();
    delivered.nextGrant();
    assertThat(waiting.await(5, TimeUnit.SECONDS)).isTrue();

    leadership.revokeCurrentTerm();
    delivered.nextRevocation();
    release.countDown();

    awaitStatus(startup, AutoStartStatus.ABORTED);
    verify(autoStartService, never()).autoStartEnabledDataSources(any());
  }

  @Test
  void onRevoked_whenInterruptedConnectWaitFails_marksAbortedWithoutPublishing() throws Exception {
    work.applicationRunnersFinished();
    var waiting = new CountDownLatch(1);
    when(resolver.getRoutableInstancesForStartup(any(), eq(1)))
        .thenAnswer(_ -> failWhenInterrupted(waiting));
    leadership.grantNextTerm();
    assertThat(waiting.await(5, TimeUnit.SECONDS)).isTrue();

    leadership.revokeCurrentTerm();

    // The failure came from abandoning the wait after leadership ended, not from a broken run.
    awaitStatus(startup, AutoStartStatus.ABORTED);
    verify(autoStartService, never()).autoStartEnabledDataSources(any());
  }

  @Test
  void onRevoked_followedByQuickRegrantDuringConnectWait_abortsAutoStartOfEndedTerm()
      throws Exception {
    work.applicationRunnersFinished();
    var waiting = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    when(resolver.getRoutableInstancesForStartup(any(), eq(1)))
        .thenAnswer(
            _ -> {
              waiting.countDown();
              awaitSwallowingInterrupts(release);
              return List.of(connectInfo("connect-new"));
            });
    leadership.grantNextTerm();
    delivered.nextGrant();
    assertThat(waiting.await(5, TimeUnit.SECONDS)).isTrue();

    leadership.revokeCurrentTerm();
    delivered.nextRevocation();
    leadership.grantNextTerm();
    delivered.nextGrant();
    release.countDown();

    // isLeader() is true again, but for term 2, so the term-1 auto-start must not publish.
    awaitStatus(startup, AutoStartStatus.ABORTED);
    verify(autoStartService, never()).autoStartEnabledDataSources(any());
    verify(byod).reconcile();
  }

  @Test
  void onRevoked_whilePublishing_letsPublishingFinishUninterrupted() throws Exception {
    work.applicationRunnersFinished();
    var routable = List.of(connectInfo("connect-new"));
    when(resolver.getRoutableInstancesForStartup(any(), eq(1))).thenReturn(routable);
    var publishing = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    var interruptedWhilePublishing = new AtomicBoolean();
    when(autoStartService.autoStartEnabledDataSources(routable))
        .thenAnswer(
            _ -> {
              publishing.countDown();
              try {
                assertThat(release.await(5, TimeUnit.SECONDS)).as("publish released").isTrue();
              } catch (InterruptedException _) {
                interruptedWhilePublishing.set(true);
                Thread.currentThread().interrupt();
              }
              if (Thread.currentThread().isInterrupted()) {
                interruptedWhilePublishing.set(true);
              }
              return new AutoStartResult(1, 0, 1);
            });
    leadership.grantNextTerm();
    delivered.nextGrant();
    assertThat(publishing.await(5, TimeUnit.SECONDS)).isTrue();

    leadership.revokeCurrentTerm();
    delivered.nextRevocation();
    release.countDown();

    awaitStatus(startup, AutoStartStatus.COMPLETED);
    assertThat(interruptedWhilePublishing).isFalse();
  }

  @Test
  void onRevoked_whilePublishingThenPublishThrows_marksFailed() throws Exception {
    work.applicationRunnersFinished();
    var routable = List.of(connectInfo("connect-new"));
    when(resolver.getRoutableInstancesForStartup(any(), eq(1))).thenReturn(routable);
    var publishing = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    when(autoStartService.autoStartEnabledDataSources(routable))
        .thenAnswer(
            _ -> {
              publishing.countDown();
              assertThat(release.await(5, TimeUnit.SECONDS)).as("publish released").isTrue();
              throw new IllegalStateException("publish failed");
            });
    leadership.grantNextTerm();
    delivered.nextGrant();
    assertThat(publishing.await(5, TimeUnit.SECONDS)).isTrue();

    leadership.revokeCurrentTerm();
    delivered.nextRevocation();
    release.countDown();

    // Publishing had begun, so some sources may already be published: FAILED, never ABORTED.
    awaitStatus(startup, AutoStartStatus.FAILED);
  }

  @Test
  void staticLeadership_runsReconciliationsWhenApplicationRunnersFinish() {
    when(resolver.getRoutableInstancesForStartup(any(), eq(1)))
        .thenReturn(List.of(connectInfo("connect-new")));
    var coordinator = staticLeadership();
    var staticWork = work(startup, coordinator);
    coordinator.addListener(staticWork);

    try {
      coordinator.start();

      // The static grant arrives during lifecycle start, before the application runners.
      assertThat(coordinator.isLeader()).isTrue();
      verifyNoInteractions(byod, resolver, autoStartService);
      assertThat(startup.autoStartStatus()).isEqualTo(AutoStartStatus.PENDING);

      staticWork.applicationRunnersFinished();

      verify(byod).reconcile();
      awaitStatus(startup, AutoStartStatus.COMPLETED);
    } finally {
      coordinator.stop();
      coordinator.destroy();
    }
  }

  @Test
  void staticLeadership_whenByodReconciliationFails_failsTheRunnerAndShutdownAbortsAutoStart() {
    var failure = new IllegalStateException("kafka unavailable");
    doThrow(failure).when(byod).reconcile();
    var waiting = new CountDownLatch(1);
    when(resolver.getRoutableInstancesForStartup(any(), eq(1)))
        .thenAnswer(_ -> blockUntilInterrupted(waiting));
    var coordinator = staticLeadership();
    var staticWork = work(startup, coordinator);
    coordinator.addListener(staticWork);

    try {
      coordinator.start();

      // The runner rethrows, which fails startup exactly as a failing ApplicationRunner does.
      assertThatThrownBy(staticWork::applicationRunnersFinished).isSameAs(failure);

      // The failed startup closes the context, whose SHUTDOWN revoke stops the Connect wait.
      coordinator.stop();
      awaitStatus(startup, AutoStartStatus.ABORTED);
      verify(autoStartService, never()).autoStartEnabledDataSources(any());
    } finally {
      coordinator.stop();
      coordinator.destroy();
    }
  }

  @Test
  void onGranted_beforeApplicationRunnersFinish_runsNothingUntilTheyFinish() {
    var routable = List.of(connectInfo("connect-new"));
    when(resolver.getRoutableInstancesForStartup(any(), eq(1))).thenReturn(routable);
    var reconcilingThread = new AtomicReference<Thread>();
    doAnswer(
            _ -> {
              reconcilingThread.set(Thread.currentThread());
              return null;
            })
        .when(byod)
        .reconcile();

    leadership.grantNextTerm();
    delivered.nextGrant();

    verifyNoInteractions(byod, resolver, autoStartService);
    assertThat(startup.autoStartStatus()).isEqualTo(AutoStartStatus.PENDING);

    work.applicationRunnersFinished();

    // Run on the runner thread, before applicationRunnersFinished returned.
    assertThat(reconcilingThread.get()).isSameAs(Thread.currentThread());
    awaitStatus(startup, AutoStartStatus.COMPLETED);
    verify(autoStartService).autoStartEnabledDataSources(routable);
  }

  @Test
  void applicationRunnersFinished_beforeAnyGrant_leavesWorkToTheGrant() {
    when(resolver.getRoutableInstancesForStartup(any(), eq(1)))
        .thenReturn(List.of(connectInfo("connect-new")));

    work.applicationRunnersFinished();

    verifyNoInteractions(byod, resolver, autoStartService);
    assertThat(startup.autoStartStatus()).isEqualTo(AutoStartStatus.PENDING);

    leadership.grantNextTerm();

    verify(byod).reconcile();
    awaitStatus(startup, AutoStartStatus.COMPLETED);
  }

  @Test
  void applicationRunnersFinished_whenRecordedGrantIsStale_runsNothingAndNextGrantRunsIt() {
    when(resolver.getRoutableInstancesForStartup(any(), eq(1)))
        .thenReturn(List.of(connectInfo("connect-new")));
    leadership.grantNextTerm();
    delivered.nextGrant();
    leadership.revokeCurrentTerm();
    delivered.nextRevocation();

    work.applicationRunnersFinished();

    verifyNoInteractions(byod, resolver, autoStartService);
    assertThat(startup.autoStartStatus()).isEqualTo(AutoStartStatus.PENDING);

    leadership.grantNextTerm();

    assertThat(delivered.nextGrant().term()).isEqualTo(2);
    verify(byod).reconcile();
    // Auto-start ran under term 2, the current one; under term 1 it would have ended ABORTED.
    awaitStatus(startup, AutoStartStatus.COMPLETED);
    verify(autoStartService).autoStartEnabledDataSources(any());
  }

  @Test
  void onGranted_staleFirstGrant_leavesBootWorkToNextGrant() throws Exception {
    when(resolver.getRoutableInstancesForStartup(any(), eq(1)))
        .thenReturn(List.of(connectInfo("connect-new")));
    var staleCase = new ScriptedLeadership("core");
    var staleStartup = new DataSourceStartupCoordinator();
    var staleDelivered = new RecordingLeadershipListener();
    var held = new CountDownLatch(1);
    var hold = new CountDownLatch(1);

    try {
      // Holds the events thread inside the term-1 grant, before the work below sees it.
      staleCase.addListener(new HoldTermOneGrant(held, hold));
      var staleWork = work(staleStartup, staleCase);
      staleWork.applicationRunnersFinished();
      staleCase.addListener(staleWork);
      staleCase.addListener(staleDelivered);

      var first = staleCase.grantNextTermAsync();
      assertThat(held.await(5, TimeUnit.SECONDS)).isTrue();
      staleCase.revokeCurrentTerm();
      var second = staleCase.grantNextTermAsync();
      hold.countDown();

      assertThat(ScriptedLeadership.awaitDelivery(first)).isEmpty();
      assertThat(ScriptedLeadership.awaitDelivery(second)).isEmpty();
      assertThat(staleDelivered.nextGrant().term()).isEqualTo(1);
      assertThat(staleDelivered.nextRevocation().term()).isEqualTo(1);
      assertThat(staleDelivered.nextGrant().term()).isEqualTo(2);
      // Auto-start ran under term 2; had the stale term-1 grant consumed the work, it would have
      // ended ABORTED because term 2 is current.
      awaitStatus(staleStartup, AutoStartStatus.COMPLETED);
      verify(byod).reconcile();
      verify(autoStartService).autoStartEnabledDataSources(any());
    } finally {
      staleCase.destroy();
    }
  }

  private LeaderStartupWork work(
      DataSourceStartupCoordinator startupCoordinator, LeadershipCoordinator coordinator) {
    return new LeaderStartupWork(
        byod, autoStartService, autoStart, resolver, startupCoordinator, coordinator, registry);
  }

  private double bootWork(String step, String outcome) {
    var counter =
        registry
            .find(LeaderStartupWork.BOOT_WORK_METER)
            .tags("step", step, "outcome", outcome)
            .counter();
    return counter == null ? 0 : counter.count();
  }

  private void assertAutoStartOutcome(String expectedOutcome) {
    for (var outcome : List.of("completed", "partial", "failed", "skipped", "aborted")) {
      assertThat(bootWork("auto_start", outcome))
          .as("auto_start outcome=%s", outcome)
          .isEqualTo(outcome.equals(expectedOutcome) ? 1.0 : 0.0);
    }
    var autoStartMeters =
        registry.find(LeaderStartupWork.BOOT_WORK_METER).tag("step", "auto_start").meters();
    assertThat(autoStartMeters).hasSize(1);
    assertThat(autoStartMeters.iterator().next().getId().getTags())
        .extracting(tag -> tag.getKey())
        .containsExactlyInAnyOrder("step", "outcome");
    assertThat(bootWork("byod", "completed")).isEqualTo(1);
  }

  private static Stream<Arguments> autoStartResultCases() {
    return Stream.of(
        Arguments.of(new AutoStartResult(2, 0, 2), AutoStartStatus.COMPLETED, "completed"),
        Arguments.of(new AutoStartResult(0, 0, 0), AutoStartStatus.COMPLETED, "completed"),
        Arguments.of(new AutoStartResult(0, 0, 3), AutoStartStatus.COMPLETED, "completed"),
        Arguments.of(new AutoStartResult(1, 1, 2), AutoStartStatus.PARTIAL, "partial"),
        Arguments.of(new AutoStartResult(0, 2, 2), AutoStartStatus.FAILED, "failed"),
        Arguments.of(new AutoStartResult(1, 1, 5), AutoStartStatus.PARTIAL, "partial"));
  }

  private static StaticLeadership staticLeadership() {
    return new StaticLeadership(
        new LeadershipRole("core"), new SimpleMeterRegistry(), Clock.systemUTC());
  }

  private static void awaitStatus(
      DataSourceStartupCoordinator startupCoordinator, AutoStartStatus expected) {
    await()
        .atMost(Duration.ofSeconds(5))
        .untilAsserted(() -> assertThat(startupCoordinator.autoStartStatus()).isEqualTo(expected));
  }

  // Like the real Connect wait: an interrupt ends the wait, keeps the interrupt flag and returns
  // whatever partial worker list was found.
  private static List<ConnectInstanceInfo> blockUntilInterrupted(CountDownLatch waiting) {
    waiting.countDown();
    try {
      Thread.sleep(Duration.ofSeconds(30));
    } catch (InterruptedException _) {
      Thread.currentThread().interrupt();
    }
    return List.of(connectInfo("partial"));
  }

  // Like a JDBC call whose socket the interrupt closed: the wait fails instead of returning.
  private static List<ConnectInstanceInfo> failWhenInterrupted(CountDownLatch waiting) {
    waiting.countDown();
    try {
      Thread.sleep(Duration.ofSeconds(30));
    } catch (InterruptedException _) {
      throw new DataAccessResourceFailureException("connection closed by interrupt");
    }
    return List.of(connectInfo("unreachable"));
  }

  // A Connect wait that swallows the interrupt, which also clears the interrupt flag.
  private static void awaitSwallowingInterrupts(CountDownLatch release) {
    var released = false;
    while (!released) {
      try {
        released = release.await(10, TimeUnit.SECONDS);
      } catch (InterruptedException _) {
        // Swallowed on purpose.
      }
    }
  }

  private static ConnectInstanceInfo connectInfo(String instanceId) {
    return new ConnectInstanceInfo(instanceId, Instant.now(), 0, instanceId + "-reg", 1);
  }

  private record HoldTermOneGrant(CountDownLatch held, CountDownLatch hold)
      implements LeadershipListener {

    @Override
    public void onGranted(LeadershipGrant grant) {
      if (grant.term() != 1) {
        return;
      }
      held.countDown();
      try {
        assertThat(hold.await(5, TimeUnit.SECONDS)).as("term-1 grant released").isTrue();
      } catch (InterruptedException _) {
        Thread.currentThread().interrupt();
      }
    }

    @Override
    public void onRevoked(LeadershipRevocation revocation) {
      // Only grants are held.
    }
  }
}
