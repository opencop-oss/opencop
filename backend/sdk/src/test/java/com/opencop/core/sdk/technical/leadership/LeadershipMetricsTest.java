// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import static org.assertj.core.api.Assertions.assertThat;

import io.micrometer.core.instrument.Meter;
import io.micrometer.core.instrument.Tag;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/**
 * The mode-agnostic leadership meters' wire contract, defined in {@link LeadershipMetrics}: literal
 * names and tag keys, so renaming a constant cannot silently change what dashboards and alerts
 * query. The Lease-only meters have the same test beside {@code LeaseMetrics}.
 */
class LeadershipMetricsTest {

  private final SimpleMeterRegistry registry = new SimpleMeterRegistry();

  @AfterEach
  void closeRegistry() {
    registry.close();
  }

  @Test
  void meters_useTheDocumentedNamesAndTagKeys() {
    var metrics =
        new LeadershipMetrics(
            registry,
            new LeadershipRole("core"),
            LeadershipProperties.Mode.KUBERNETES,
            () -> LeadershipState.WAITING,
            () -> 0,
            new MutableClock(Instant.parse("2026-09-23T12:00:00Z")));

    metrics.transition(
        LeadershipState.WAITING, LeadershipState.LEADING, LeadershipTransitionReason.ACQUIRED);

    assertThat(tagKeysByMeterName())
        .containsExactlyInAnyOrderEntriesOf(
            Map.of(
                "opencop_leadership_leading", Set.of("role", "mode"),
                "opencop_leadership_term", Set.of("role", "mode"),
                "opencop_leadership_waiting_seconds", Set.of("role", "mode"),
                "opencop_leadership_transitions_total", Set.of("role", "mode", "to", "reason")));
    assertThat(
            registry
                .get("opencop_leadership_transitions_total")
                .tags("role", "core", "mode", "kubernetes", "to", "leading", "reason", "acquired")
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
