// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.reconciliation;

import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

import com.opencop.core.api.general.business.service.DataSourceAssignmentReconciler;
import com.opencop.core.api.general.technical.config.CoreProperties;
import com.opencop.core.api.general.technical.config.DataSourceStartupCoordinator;
import com.opencop.core.sdk.technical.leadership.ScriptedLeadership;
import java.time.Duration;
import java.util.function.Consumer;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

class DataSourceAssignmentReconciliationSchedulerTest {

  private final ScriptedLeadership leadership = new ScriptedLeadership("core");

  @AfterEach
  void destroyLeadership() {
    leadership.destroy();
  }

  @Test
  void scheduler_pendingAndRunningBlock_untilAutoStartBecomesPartial() throws Exception {
    var reconciler = mock(DataSourceAssignmentReconciler.class);
    var startupCoordinator = new DataSourceStartupCoordinator();
    var scheduler = scheduler(reconciler, startupCoordinator);

    try {
      scheduler.start();

      Thread.sleep(100);
      verify(reconciler, never()).reconcileOnce();

      startupCoordinator.autoStartStarted();
      Thread.sleep(100);
      verify(reconciler, never()).reconcileOnce();

      startupCoordinator.autoStartPartial();

      verify(reconciler, timeout(500).atLeastOnce()).reconcileOnce();
    } finally {
      scheduler.stop();
    }
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("terminalStartupCases")
  void scheduler_runsWhenStartupAutoStartIsTerminal(
      String startupStatus, Consumer<DataSourceStartupCoordinator> terminalTransition) {
    var reconciler = mock(DataSourceAssignmentReconciler.class);
    var startupCoordinator = new DataSourceStartupCoordinator();
    terminalTransition.accept(startupCoordinator);
    var scheduler = scheduler(reconciler, startupCoordinator);

    try {
      scheduler.start();

      verify(reconciler, timeout(500).atLeastOnce()).reconcileOnce();
    } finally {
      scheduler.stop();
    }
  }

  @Test
  void scheduler_startedBeforeGrant_runsAfterGrant() throws Exception {
    var reconciler = mock(DataSourceAssignmentReconciler.class);
    var startupCoordinator = new DataSourceStartupCoordinator();
    startupCoordinator.autoStartSkipped();
    var scheduler = scheduler(reconciler, startupCoordinator, leadership);

    try {
      scheduler.start();
      Thread.sleep(100);
      verify(reconciler, never()).reconcileOnce();

      leadership.grantNextTerm();

      verify(reconciler, timeout(500).atLeastOnce()).reconcileOnce();
    } finally {
      scheduler.stop();
    }
  }

  @Test
  void scheduler_afterRevoke_skipsTicksUntilGrantedAgain() throws Exception {
    var reconciler = mock(DataSourceAssignmentReconciler.class);
    var startupCoordinator = new DataSourceStartupCoordinator();
    startupCoordinator.autoStartSkipped();
    var scheduler = scheduler(reconciler, startupCoordinator);

    try {
      scheduler.start();
      verify(reconciler, timeout(500).atLeastOnce()).reconcileOnce();

      leadership.revokeCurrentTerm();
      // A tick admitted just before the revoke may still finish; only later ticks must skip.
      Thread.sleep(50);
      clearInvocations(reconciler);
      Thread.sleep(100);
      verify(reconciler, never()).reconcileOnce();

      leadership.grantNextTerm();

      verify(reconciler, timeout(500).atLeastOnce()).reconcileOnce();
    } finally {
      scheduler.stop();
    }
  }

  private static Stream<Arguments> terminalStartupCases() {
    Consumer<DataSourceStartupCoordinator> skipped = DataSourceStartupCoordinator::autoStartSkipped;
    Consumer<DataSourceStartupCoordinator> failed = DataSourceStartupCoordinator::autoStartFailed;
    Consumer<DataSourceStartupCoordinator> partial = DataSourceStartupCoordinator::autoStartPartial;
    Consumer<DataSourceStartupCoordinator> aborted = DataSourceStartupCoordinator::autoStartAborted;

    return Stream.of(
        Arguments.of("skipped", skipped),
        Arguments.of("failed", failed),
        Arguments.of("partial", partial),
        Arguments.of("aborted", aborted));
  }

  private DataSourceAssignmentReconciliationScheduler scheduler(
      DataSourceAssignmentReconciler reconciler, DataSourceStartupCoordinator startupCoordinator) {
    leadership.grantNextTerm();
    return scheduler(reconciler, startupCoordinator, leadership);
  }

  private static DataSourceAssignmentReconciliationScheduler scheduler(
      DataSourceAssignmentReconciler reconciler,
      DataSourceStartupCoordinator startupCoordinator,
      ScriptedLeadership leadership) {
    var properties = new CoreProperties.AssignmentReconciliation();
    properties.setInitialDelay(Duration.ZERO);
    properties.setInterval(Duration.ofMillis(10));
    return new DataSourceAssignmentReconciliationScheduler(
        reconciler, properties, startupCoordinator, leadership);
  }
}
