// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.media;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.opencop.core.api.general.ports.usecase.media.DirectMediaUpload;
import com.opencop.core.api.general.technical.config.CoreProperties;
import com.opencop.core.sdk.technical.leadership.ScriptedLeadership;
import java.time.Duration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class AbandonedUploadCleanupSchedulerTest {

  private final ScriptedLeadership leadership = new ScriptedLeadership("core");
  private final DirectMediaUpload directMediaUpload = mock(DirectMediaUpload.class);

  @AfterEach
  void destroyLeadership() {
    leadership.destroy();
  }

  @Test
  void tick_onTheLeader_deletesUploadsOlderThanTheRetention() {
    leadership.grantNextTerm();
    var properties = new CoreProperties.AbandonedUploadCleanup();
    properties.setRetention(Duration.ofHours(6));
    var scheduler = new AbandonedUploadCleanupScheduler(directMediaUpload, properties, leadership);

    scheduler.safeCleanup();

    verify(directMediaUpload)
        .deleteAbandoned(Duration.ofHours(6), AbandonedUploadCleanupScheduler.BATCH_SIZE);
  }

  @Test
  void tick_onAFollower_doesNothing() {
    var scheduler =
        new AbandonedUploadCleanupScheduler(
            directMediaUpload, new CoreProperties.AbandonedUploadCleanup(), leadership);

    scheduler.safeCleanup();

    verify(directMediaUpload, never()).deleteAbandoned(any(), anyInt());
  }
}
