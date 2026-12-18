// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.technical.leadership.LeadershipProperties;
import io.fabric8.kubernetes.client.ConfigBuilder;
import io.fabric8.kubernetes.client.KubernetesClient;
import io.fabric8.kubernetes.client.KubernetesClientBuilder;
import io.fabric8.kubernetes.client.extended.leaderelection.LeaderCallbacks;
import io.fabric8.kubernetes.client.extended.leaderelection.LeaderElectionConfigBuilder;
import io.fabric8.kubernetes.client.extended.leaderelection.resourcelock.LeaseLock;
import java.net.URI;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import org.junit.jupiter.api.Test;

/**
 * The SDK validates the Lease timings itself, so a bad value fails at startup by property name
 * instead of as a pod that serves but never leads. This pins that validation to the fabric8
 * elector's own checks, across the boundaries of each inequality, within the SDK's supported
 * domain: a whole-second lease duration (the Lease field is whole seconds) and millisecond renew
 * and retry periods.
 */
class LeaseTimingParityTest {

  private static final long[] LEASE_SECONDS = {1, 2, 3, 30};
  private static final long[] RENEW_MILLIS = {
    1, 2, 999, 1000, 1001, 1999, 2000, 2001, 2199, 2200, 2201, 2999, 3000, 20000, 29999, 30000
  };
  // Around renew = retry + ceil(1.2 x retry) for the renew values above, and fabric8's rounding.
  private static final long[] RETRY_MILLIS = {1, 2, 454, 455, 833, 834, 908, 909, 910, 999, 5000};

  @Test
  void sdkValidation_acceptsExactlyTheTimingsTheFabric8ElectorAccepts() {
    var config =
        new ConfigBuilder().withAutoConfigure(false).withMasterUrl("https://127.0.0.1:1/").build();
    try (var client = new KubernetesClientBuilder().withConfig(config).build()) {
      var mismatches = new ArrayList<String>();
      int accepted = 0;
      int checked = 0;
      for (var leaseSeconds : LEASE_SECONDS) {
        for (var renewMillis : RENEW_MILLIS) {
          for (var retryMillis : RETRY_MILLIS) {
            var lease = Duration.ofSeconds(leaseSeconds);
            var renew = Duration.ofMillis(renewMillis);
            var retry = Duration.ofMillis(retryMillis);
            var sdk = sdkAccepts(lease, renew, retry);
            if (sdk != fabric8Accepts(client, lease, renew, retry)) {
              mismatches.add(
                  "lease=" + lease + " renew=" + renew + " retry=" + retry + " sdk=" + sdk);
            }
            accepted += sdk ? 1 : 0;
            checked++;
          }
        }
      }

      assertThat(mismatches).isEmpty();
      assertThat(accepted).as("the grid covers both outcomes").isPositive().isLessThan(checked);
    }
  }

  private static boolean sdkAccepts(Duration lease, Duration renew, Duration retry) {
    try {
      new LeadershipProperties.Kubernetes(
          "opencop-core-leader",
          "test",
          Path.of("/unused"),
          URI.create("https://kubernetes.default.svc"),
          lease,
          renew,
          retry,
          Duration.ofSeconds(3));
      return true;
    } catch (IllegalArgumentException _) {
      return false;
    }
  }

  private static boolean fabric8Accepts(
      KubernetesClient client, Duration lease, Duration renew, Duration retry) {
    try {
      var config =
          new LeaderElectionConfigBuilder()
              .withName("timing-parity")
              .withLock(new LeaseLock("test", "opencop-core-leader", "parity"))
              .withLeaseDuration(lease)
              .withRenewDeadline(renew)
              .withRetryPeriod(retry)
              .withLeaderCallbacks(new LeaderCallbacks(() -> {}, () -> {}, _ -> {}))
              .build();
      client.leaderElector().withConfig(config).build(); // validates; starts nothing
      return true;
    } catch (IllegalArgumentException _) {
      return false;
    }
  }
}
