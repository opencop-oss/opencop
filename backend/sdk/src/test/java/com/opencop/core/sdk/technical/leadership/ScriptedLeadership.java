// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * A leadership coordinator for any role that tests grant and revoke by hand. It reuses the sdk's
 * real state machine: {@code isLeader()} and {@code term()} change before listeners run, callbacks
 * run in order on the {@code leadership-events-<role>} thread, and a late listener gets the current
 * grant replayed. {@code start()} grants nothing. Call {@code destroy()} after each test.
 *
 * <p>Listener failures are surfaced: {@link #grantNextTerm()} fails when a listener threw, and a
 * test that expects a failure inspects the future from {@link #grantNextTermAsync()}.
 */
public final class ScriptedLeadership extends AbstractLeadershipCoordinator {

  private static final Duration DELIVERY_WAIT = Duration.ofSeconds(5);

  public ScriptedLeadership(String role) {
    super(
        new LeadershipRole(role),
        LeadershipProperties.Mode.KUBERNETES,
        "scripted-" + role,
        new SimpleMeterRegistry(),
        Clock.systemUTC());
  }

  /**
   * Grants the next term without waiting: {@code isLeader()} and {@code term()} change on return,
   * listeners run later on the events thread, and the future completes with their failures.
   */
  public Future<List<Throwable>> grantNextTermAsync() {
    return grant(LeadershipTransitionReason.ACQUIRED);
  }

  /**
   * Grants the next term and waits until every listener handled it.
   *
   * @throws IllegalStateException when a listener failed, with the first failure as its cause and
   *     the others suppressed
   */
  public void grantNextTerm() {
    var failures = awaitDelivery(grantNextTermAsync());
    if (failures.isEmpty()) {
      return;
    }
    var failure =
        new IllegalStateException(
            "A leadership listener failed the grant of term " + term(), failures.getFirst());
    failures.stream().skip(1).forEach(failure::addSuppressed);
    throw failure;
  }

  /** Waits up to 5 s for a grant's delivery and returns the listener failures. */
  public static List<Throwable> awaitDelivery(Future<List<Throwable>> delivery) {
    try {
      return delivery.get(DELIVERY_WAIT.toMillis(), TimeUnit.MILLISECONDS);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException("Interrupted while waiting for the grant delivery", e);
    } catch (ExecutionException | TimeoutException e) {
      throw new IllegalStateException("The grant was not delivered", e);
    }
  }

  /** Revokes the current term; {@code isLeader()} is false on return, listeners run later. */
  public void revokeCurrentTerm() {
    loseLeadership(LeadershipTransitionReason.RENEWAL_FAILED);
  }

  @Override
  protected void doStart() {
    // Grants come only from grantNextTerm() and grantNextTermAsync().
  }

  @Override
  protected void afterClose() {
    // Nothing to release.
  }
}
