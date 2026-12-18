// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.runtime;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

import com.opencop.core.api.general.technical.config.CoreProperties;
import com.opencop.core.sdk.ports.gateway.api.ConnectWorkerHealthMaintenance;
import com.opencop.core.sdk.technical.leadership.ScriptedLeadership;
import java.time.Duration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class ConnectWorkerRunCleanupSchedulerTest {

  private final ScriptedLeadership leadership = new ScriptedLeadership("core");

  @AfterEach
  void destroyLeadership() {
    leadership.destroy();
  }

  @Test
  void scheduler_doesNotRunWhenDisabled() throws Exception {
    var maintenance = mock(ConnectWorkerHealthMaintenance.class);
    leadership.grantNextTerm();
    var properties = properties();
    properties.setEnabled(false);
    var scheduler = new ConnectWorkerRunCleanupScheduler(maintenance, properties, leadership);

    try {
      scheduler.start();

      Thread.sleep(100);
      verify(maintenance, never()).deleteStoppedOrExpiredOlderThan(any());
    } finally {
      scheduler.stop();
    }
  }

  @Test
  void scheduler_doesNotRunOnNonLeaderCore() throws Exception {
    var maintenance = mock(ConnectWorkerHealthMaintenance.class);
    var scheduler = new ConnectWorkerRunCleanupScheduler(maintenance, properties(), leadership);

    try {
      scheduler.start();

      Thread.sleep(100);
      verify(maintenance, never()).deleteStoppedOrExpiredOlderThan(any());
    } finally {
      scheduler.stop();
    }
  }

  @Test
  void scheduler_startedBeforeGrant_runsAfterGrant() throws Exception {
    var maintenance = mock(ConnectWorkerHealthMaintenance.class);
    var scheduler = new ConnectWorkerRunCleanupScheduler(maintenance, properties(), leadership);

    try {
      scheduler.start();
      Thread.sleep(100);
      verify(maintenance, never()).deleteStoppedOrExpiredOlderThan(any());

      leadership.grantNextTerm();

      verify(maintenance, timeout(500).atLeastOnce())
          .deleteStoppedOrExpiredOlderThan(Duration.ofDays(30));
    } finally {
      scheduler.stop();
    }
  }

  @Test
  void scheduler_runsCleanupOnLeaderCore() {
    var maintenance = mock(ConnectWorkerHealthMaintenance.class);
    leadership.grantNextTerm();
    var scheduler = new ConnectWorkerRunCleanupScheduler(maintenance, properties(), leadership);

    try {
      scheduler.start();

      verify(maintenance, timeout(500).atLeastOnce())
          .deleteStoppedOrExpiredOlderThan(Duration.ofDays(30));
    } finally {
      scheduler.stop();
    }
  }

  @Test
  void scheduler_continuesAfterCleanupFailure() {
    var maintenance = mock(ConnectWorkerHealthMaintenance.class);
    doThrow(new IllegalStateException("postgres unavailable"))
        .doReturn(0)
        .when(maintenance)
        .deleteStoppedOrExpiredOlderThan(Duration.ofDays(30));
    leadership.grantNextTerm();
    var scheduler = new ConnectWorkerRunCleanupScheduler(maintenance, properties(), leadership);

    try {
      scheduler.start();

      verify(maintenance, timeout(500).atLeast(2))
          .deleteStoppedOrExpiredOlderThan(Duration.ofDays(30));
    } finally {
      scheduler.stop();
    }
  }

  private static CoreProperties.ConnectWorkerRunCleanup properties() {
    var properties = new CoreProperties.ConnectWorkerRunCleanup();
    properties.setInitialDelay(Duration.ZERO);
    properties.setInterval(Duration.ofMillis(10));
    properties.setRetention(Duration.ofDays(30));
    return properties;
  }
}
