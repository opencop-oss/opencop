// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import io.fabric8.kubernetes.client.KubernetesClientException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Counts and logs the Lease calls that fail inside an elector term: fabric8's reads (GET) and
 * writes (PATCH). The preflight sees API failures only between terms, and a term that is not
 * leading never ends on its own, so a follower that can no longer read or write the Lease (the API
 * unreachable, or {@code get} or {@code patch} denied after its term began) would otherwise look
 * healthy until the leader went away.
 *
 * <p>It only observes: the caller rethrows the same exception and fabric8 retries it on its own
 * period. Not counted: a 409 conflict, which is ordinary contention between replicas, and the
 * rejections leadership raises itself (a superseded term's write, a create attempt), which never
 * reach the API. A 404 on read is not an exception here; it is the missing-record path.
 *
 * <p>One instance serves every term of a coordinator, so a new term cannot reset the log limit.
 */
final class LeaseCallFailures {

  static final Duration LOG_INTERVAL = Duration.ofMinutes(1);
  private static final Logger log = LoggerFactory.getLogger(LeaseCallFailures.class);

  /** The Lease call that failed, as the meter's {@code call} tag. */
  enum Call {
    GET,
    PATCH;

    String tagValue() {
      return name().toLowerCase(Locale.ROOT);
    }
  }

  private final LeaseMetrics metrics;
  private final String roleName;
  private final String lease;
  private final Clock clock;
  private final Map<String, Instant> lastLogged = new HashMap<>(); // guarded by itself

  LeaseCallFailures(LeaseMetrics metrics, String roleName, String lease, Clock clock) {
    this.metrics = metrics;
    this.roleName = roleName;
    this.lease = lease;
    this.clock = clock;
  }

  /** Called from fabric8's elector threads; short, and takes no coordinator lock. */
  void report(Call call, KubernetesClientException failure) {
    var reason = LeasePreflight.classify(failure);
    if (reason == LeasePreflight.Outcome.CONFLICT) {
      return;
    }
    metrics.leaseCallFailed(call, reason);
    if (firstInInterval(call, reason)) {
      log.warn(
          "Leadership Lease {} {} failed for role={}: {} ({}); the client retries it, and while it"
              + " fails this pod can neither take over nor renew the Lease (logged at most once a"
              + " minute per call and reason)",
          lease,
          call,
          roleName,
          reason.name().toLowerCase(Locale.ROOT),
          LeasePreflight.describe(failure));
    }
  }

  private boolean firstInInterval(Call call, LeasePreflight.Outcome reason) {
    var key = call + "/" + reason;
    var now = clock.instant();
    synchronized (lastLogged) {
      var previous = lastLogged.get(key);
      if (previous != null && Duration.between(previous, now).compareTo(LOG_INTERVAL) < 0) {
        return false;
      }
      lastLogged.put(key, now);
      return true;
    }
  }
}
