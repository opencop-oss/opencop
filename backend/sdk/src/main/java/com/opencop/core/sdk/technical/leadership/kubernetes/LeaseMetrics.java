// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import com.opencop.core.sdk.technical.leadership.LeadershipMetrics;
import com.opencop.core.sdk.technical.leadership.LeadershipProperties;
import com.opencop.core.sdk.technical.leadership.LeadershipRole;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Tags;
import java.util.Locale;

/**
 * The meters only Lease leadership emits, tagged {@code role} and {@code mode} like the
 * mode-agnostic ones in {@link LeadershipMetrics}; the preflight counter adds {@code reason}, and
 * the Lease call counter {@code call} and {@code reason}. No identity or holder ever becomes a tag.
 */
final class LeaseMetrics {

  /** Counter: elector terms abandoned by the liveness watchdog. */
  static final String TERM_ABANDONED = "opencop_leadership_term_abandoned_total";

  /** Counter: Lease preflight failures, tagged {@code reason}. */
  static final String PREFLIGHT_FAILURES = "opencop_leadership_preflight_failures_total";

  /** Counter: failed Lease calls inside an elector term, tagged {@code call} and {@code reason}. */
  static final String LEASE_CALL_FAILURES = "opencop_leadership_lease_call_failures_total";

  private final MeterRegistry registry;
  private final Tags tags;

  LeaseMetrics(MeterRegistry registry, LeadershipRole role) {
    this.registry = registry;
    this.tags = LeadershipMetrics.tags(role, LeadershipProperties.Mode.KUBERNETES);
  }

  void termAbandoned() {
    Counter.builder(TERM_ABANDONED).tags(tags).register(registry).increment();
  }

  void leaseCallFailed(LeaseCallFailures.Call call, LeasePreflight.Outcome reason) {
    Counter.builder(LEASE_CALL_FAILURES)
        .tags(tags)
        .tag("call", call.tagValue())
        .tag("reason", reason.name().toLowerCase(Locale.ROOT))
        .register(registry)
        .increment();
  }

  void preflightFailed(LeasePreflight.Outcome reason) {
    Counter.builder(PREFLIGHT_FAILURES)
        .tags(tags)
        .tag("reason", reason.name().toLowerCase(Locale.ROOT))
        .register(registry)
        .increment();
  }
}
