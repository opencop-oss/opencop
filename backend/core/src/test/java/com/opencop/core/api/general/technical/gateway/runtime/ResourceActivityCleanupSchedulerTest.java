// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.runtime;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

import com.opencop.core.api.general.ports.technical.gateway.ResourceActivityMaintenance;
import com.opencop.core.api.general.technical.config.CoreProperties;
import com.opencop.core.sdk.technical.leadership.ScriptedLeadership;
import java.time.Duration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class ResourceActivityCleanupSchedulerTest {

  private final ScriptedLeadership leadership = new ScriptedLeadership("core");

  @AfterEach
  void destroyLeadership() {
    leadership.destroy();
  }

  @Test
  void scheduler_doesNotRunWhenDisabled() throws Exception {
    var maintenance = mock(ResourceActivityMaintenance.class);
    leadership.grantNextTerm();
    var properties = properties();
    properties.setEnabled(false);
    var scheduler = new ResourceActivityCleanupScheduler(maintenance, properties, leadership);

    try {
      scheduler.start();

      Thread.sleep(100);
      verify(maintenance, never()).deleteActivityOlderThan(any());
      verify(maintenance, never()).deleteOrphanedProjections();
    } finally {
      scheduler.stop();
    }
  }

  @Test
  void scheduler_doesNotRunOnNonLeaderCore() throws Exception {
    var maintenance = mock(ResourceActivityMaintenance.class);
    var scheduler = new ResourceActivityCleanupScheduler(maintenance, properties(), leadership);

    try {
      scheduler.start();

      Thread.sleep(100);
      verify(maintenance, never()).deleteActivityOlderThan(any());
      verify(maintenance, never()).deleteOrphanedProjections();
    } finally {
      scheduler.stop();
    }
  }

  @Test
  void scheduler_startedBeforeGrant_runsAfterGrant() throws Exception {
    var maintenance = mock(ResourceActivityMaintenance.class);
    var scheduler = new ResourceActivityCleanupScheduler(maintenance, properties(), leadership);

    try {
      scheduler.start();
      Thread.sleep(100);
      verify(maintenance, never()).deleteActivityOlderThan(any());

      leadership.grantNextTerm();

      verify(maintenance, timeout(500).atLeastOnce()).deleteActivityOlderThan(Duration.ofDays(7));
      verify(maintenance, timeout(500).atLeastOnce()).deleteOrphanedProjections();
    } finally {
      scheduler.stop();
    }
  }

  @Test
  void scheduler_runsCleanupOnLeaderCore() {
    var maintenance = mock(ResourceActivityMaintenance.class);
    leadership.grantNextTerm();
    var scheduler = new ResourceActivityCleanupScheduler(maintenance, properties(), leadership);

    try {
      scheduler.start();

      verify(maintenance, timeout(500).atLeastOnce()).deleteActivityOlderThan(Duration.ofDays(7));
      verify(maintenance, timeout(500).atLeastOnce()).deleteOrphanedProjections();
    } finally {
      scheduler.stop();
    }
  }

  private static CoreProperties.ResourceActivityCleanup properties() {
    var properties = new CoreProperties.ResourceActivityCleanup();
    properties.setInitialDelay(Duration.ZERO);
    properties.setInterval(Duration.ofMillis(10));
    properties.setRetention(Duration.ofDays(7));
    return properties;
  }
}
