// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.integration.benchmark;

/**
 * Network latency added in each direction between the processor and every dependency it reaches
 * over the network.
 *
 * <p>Toxiproxy delays each chunk by {@code latency} plus a whole-millisecond offset drawn uniformly
 * from {@code [-jitter, jitter)}. A latency of 1 ms with 1 ms of jitter therefore delays by 0 or 1
 * ms, a mean of 0.5 ms, which is how the sub-millisecond same-zone profile is expressed.
 */
enum LatencyProfile {
  /** About 0.5 ms each way: services and stores in one availability zone. */
  SAME_ZONE(1, 1),
  /** About 1.5 ms ± 0.5 each way: a store in another zone, or a managed service off the box. */
  CROSS_ZONE(2, 1);

  private final long latencyMillis;
  private final long jitterMillis;

  LatencyProfile(long latencyMillis, long jitterMillis) {
    this.latencyMillis = latencyMillis;
    this.jitterMillis = jitterMillis;
  }

  long latencyMillis() {
    return latencyMillis;
  }

  long jitterMillis() {
    return jitterMillis;
  }

  double meanOneWayMillis() {
    return latencyMillis - jitterMillis / 2.0;
  }

  double meanRoundTripMillis() {
    return 2 * meanOneWayMillis();
  }
}
