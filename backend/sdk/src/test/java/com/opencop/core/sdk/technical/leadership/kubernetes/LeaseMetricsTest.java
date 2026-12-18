// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.technical.leadership.LeadershipRole;
import io.micrometer.core.instrument.Meter;
import io.micrometer.core.instrument.Tag;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/**
 * The Lease-only meters' wire contract, defined in {@link LeaseMetrics}: literal names and tag
 * keys, carrying the same {@code role} and {@code mode} tags as the mode-agnostic meters.
 */
class LeaseMetricsTest {

  private final SimpleMeterRegistry registry = new SimpleMeterRegistry();

  @AfterEach
  void closeRegistry() {
    registry.close();
  }

  @Test
  void meters_useTheDocumentedNamesAndTagKeys() {
    var metrics = new LeaseMetrics(registry, new LeadershipRole("core"));

    metrics.termAbandoned();
    metrics.preflightFailed(LeasePreflight.Outcome.LEASE_MISSING);
    metrics.leaseCallFailed(LeaseCallFailures.Call.PATCH, LeasePreflight.Outcome.FORBIDDEN);

    assertThat(tagKeysByMeterName())
        .containsExactlyInAnyOrderEntriesOf(
            Map.of(
                "opencop_leadership_term_abandoned_total", Set.of("role", "mode"),
                "opencop_leadership_preflight_failures_total", Set.of("role", "mode", "reason"),
                "opencop_leadership_lease_call_failures_total",
                    Set.of("role", "mode", "call", "reason")));
    assertThat(
            registry
                .get("opencop_leadership_term_abandoned_total")
                .tags("role", "core", "mode", "kubernetes")
                .counter()
                .count())
        .isEqualTo(1.0);
    assertThat(
            registry
                .get("opencop_leadership_preflight_failures_total")
                .tags("role", "core", "mode", "kubernetes", "reason", "lease_missing")
                .counter()
                .count())
        .isEqualTo(1.0);
    assertThat(
            registry
                .get("opencop_leadership_lease_call_failures_total")
                .tags("role", "core", "mode", "kubernetes", "call", "patch", "reason", "forbidden")
                .counter()
                .count())
        .isEqualTo(1.0);
  }

  private Map<String, Set<String>> tagKeysByMeterName() {
    var tagKeys = new TreeMap<String, Set<String>>();
    for (Meter meter : registry.getMeters()) {
      var keys = new TreeSet<String>();
      meter.getId().getTags().stream().map(Tag::getKey).forEach(keys::add);
      tagKeys.merge(
          meter.getId().getName(),
          keys,
          (existing, added) -> {
            existing.addAll(added);
            return existing;
          });
    }
    return tagKeys;
  }
}
