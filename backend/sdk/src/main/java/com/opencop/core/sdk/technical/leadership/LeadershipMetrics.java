// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Tags;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.function.IntSupplier;
import java.util.function.Supplier;

/**
 * The mode-agnostic leadership meters. Every meter carries exactly the tags {@code role} and {@code
 * mode}; the transitions counter adds {@code to} and {@code reason}. Lease leadership registers its
 * own meters with the same two tags, built by {@link #tags}. No identity or holder ever becomes a
 * tag.
 */
public final class LeadershipMetrics {

  /** Gauge: 1 while this process leads, else 0. */
  public static final String LEADING = "opencop_leadership_leading";

  /** Gauge: this process's leadership-term counter. */
  public static final String TERM = "opencop_leadership_term";

  /** Counter: state transitions, tagged {@code to} and {@code reason}. */
  public static final String TRANSITIONS = "opencop_leadership_transitions_total";

  /** Gauge: seconds since this process last stopped leading (or started); 0 while leading. */
  public static final String WAITING_SECONDS = "opencop_leadership_waiting_seconds";

  private final MeterRegistry registry;
  private final Tags tags;
  private final Supplier<LeadershipState> state;
  private final Clock clock;
  private volatile Instant notLeadingSince;

  LeadershipMetrics(
      MeterRegistry registry,
      LeadershipRole role,
      LeadershipProperties.Mode mode,
      Supplier<LeadershipState> state,
      IntSupplier term,
      Clock clock) {
    this.registry = registry;
    this.tags = tags(role, mode);
    this.state = state;
    this.clock = clock;
    this.notLeadingSince = clock.instant();
    // Gauge.builder(name, Supplier) holds the supplier strongly, so the gauges live as long as
    // the registry does.
    Gauge.builder(LEADING, this::leadingValue).tags(tags).register(registry);
    Gauge.builder(TERM, term::getAsInt).tags(tags).register(registry);
    Gauge.builder(WAITING_SECONDS, this::waitingSeconds).tags(tags).register(registry);
  }

  /** The tags every leadership meter carries: {@code role} and the lower-case {@code mode}. */
  public static Tags tags(LeadershipRole role, LeadershipProperties.Mode mode) {
    return Tags.of("role", role.name(), "mode", mode.name().toLowerCase(Locale.ROOT));
  }

  void transition(LeadershipState from, LeadershipState to, LeadershipTransitionReason reason) {
    if (from == LeadershipState.LEADING && to != LeadershipState.LEADING) {
      notLeadingSince = clock.instant();
    }
    Counter.builder(TRANSITIONS)
        .tags(tags)
        .tag("to", to.name().toLowerCase(Locale.ROOT))
        .tag("reason", reason.tagValue())
        .register(registry)
        .increment();
  }

  private Number leadingValue() {
    return state.get() == LeadershipState.LEADING ? 1 : 0;
  }

  private Number waitingSeconds() {
    if (state.get() == LeadershipState.LEADING) {
      return 0;
    }
    return Duration.between(notLeadingSince, clock.instant()).toMillis() / 1_000.0;
  }
}
