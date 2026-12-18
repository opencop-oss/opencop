// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import com.opencop.core.sdk.helper.InstanceIdentity;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Clock;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Future;

/**
 * Static leadership, the default mode for an opted-in role: the process is granted leadership (term
 * 1) once in lifecycle {@code start()} and keeps it until the context stops, when listeners receive
 * a {@code SHUTDOWN} revoke. There is no Kubernetes client, no Lease and no way to lose leadership
 * while running.
 */
public final class StaticLeadership extends AbstractLeadershipCoordinator {

  public StaticLeadership(LeadershipRole role, MeterRegistry meterRegistry, Clock clock) {
    super(
        role,
        LeadershipProperties.Mode.STATIC,
        InstanceIdentity.resolveInstanceId(role.name()),
        meterRegistry,
        clock);
  }

  @Override
  protected void doStart() {
    // Blocks until every listener has handled the startup grant, so the grant completes before
    // ApplicationReadyEvent, and a listener failure fails startup as an ApplicationRunner failure
    // would.
    var failures = awaitStartupDelivery(grant(LeadershipTransitionReason.STATIC_GRANT));
    if (!failures.isEmpty()) {
      var failure =
          new IllegalStateException(
              "Leadership listener failed during the static startup grant for role="
                  + role().name(),
              failures.getFirst());
      failures.stream().skip(1).forEach(failure::addSuppressed);
      throw failure;
    }
  }

  @Override
  protected void afterClose() {
    // Nothing to release: static leadership holds no Lease and no thread of its own.
  }

  private List<Throwable> awaitStartupDelivery(Future<List<Throwable>> delivery) {
    try {
      return delivery.get();
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException(
          "Interrupted while delivering the static leadership grant for role=" + role().name(), e);
    } catch (ExecutionException e) {
      throw new IllegalStateException(
          "Static leadership grant delivery failed for role=" + role().name(), e.getCause());
    }
  }
}
