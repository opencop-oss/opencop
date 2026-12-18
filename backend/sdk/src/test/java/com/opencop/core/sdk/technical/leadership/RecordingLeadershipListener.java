// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.fail;

import java.time.Duration;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/** Records grants and revocations, in arrival order, into one queue. */
public final class RecordingLeadershipListener implements LeadershipListener {

  private static final Duration EVENT_WAIT = Duration.ofSeconds(5);

  private final LinkedBlockingQueue<Object> events = new LinkedBlockingQueue<>();

  @Override
  public void onGranted(LeadershipGrant grant) {
    events.add(grant);
  }

  @Override
  public void onRevoked(LeadershipRevocation revocation) {
    events.add(revocation);
  }

  /** The next event, which must be a grant arriving within 5 s. */
  public LeadershipGrant nextGrant() {
    return next(LeadershipGrant.class);
  }

  /** The next event, which must be a revocation arriving within 5 s. */
  public LeadershipRevocation nextRevocation() {
    return next(LeadershipRevocation.class);
  }

  /** Asserts that no event arrives within {@code wait}. */
  public void assertQuietFor(Duration wait) {
    assertThat(poll(wait)).as("unexpected leadership event").isNull();
  }

  private <T> T next(Class<T> type) {
    var event = poll(EVENT_WAIT);
    if (event == null) {
      fail("No leadership event within " + EVENT_WAIT + "; expected " + type.getSimpleName());
    }
    assertThat(event).isInstanceOf(type);
    return type.cast(event);
  }

  private Object poll(Duration wait) {
    try {
      return events.poll(wait.toMillis(), TimeUnit.MILLISECONDS);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new AssertionError("Interrupted while waiting for a leadership event", e);
    }
  }
}
