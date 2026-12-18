// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.technical.leadership.MutableClock;
import io.fabric8.kubernetes.api.model.coordination.v1.LeaseBuilder;
import io.fabric8.kubernetes.client.KubernetesClient;
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class LeasePreflightTest {

  private static final String NAMESPACE = "opencop-test";
  private static final String LEASE_NAME = "opencop-core-leader";
  private static final String LEASE_PATH =
      "/apis/coordination.k8s.io/v1/namespaces/opencop-test/leases/opencop-core-leader";

  @TempDir Path dir;

  private final MutableClock clock = new MutableClock(Instant.parse("2026-09-23T12:00:00Z"));
  private FakeKubernetesApiServer server;
  private ServiceAccountFixture serviceAccount;
  private KubernetesClient client;
  private LeasePreflight preflight;

  @BeforeEach
  void startServer() {
    server = FakeKubernetesApiServer.start();
    serviceAccount = ServiceAccountFixture.create(dir, "preflight-token", NAMESPACE);
    // The production client: no fabric8 retries, 3 s timeouts, the rotating-token provider.
    client =
        new KubernetesLeaseClientFactory(serviceAccount.settings(server.url()), clock)
            .createClient();
    preflight = new LeasePreflight(client, NAMESPACE, LEASE_NAME, Duration.ofSeconds(30));
  }

  @AfterEach
  void stopServer() {
    client.close();
    server.close();
  }

  @Test
  void run_whenLeaseHasCompleteRecord_returnsReadyWithoutPatching() {
    var now = ZonedDateTime.now(ZoneOffset.UTC);
    server.reply(
        "GET",
        LEASE_PATH,
        200,
        lease()
            .withNewSpec()
            .withHolderIdentity("other-pod")
            .withLeaseDurationSeconds(30)
            .withAcquireTime(now)
            .withRenewTime(now)
            .withLeaseTransitions(2)
            .endSpec()
            .build());

    var result = preflight.run();

    assertThat(result.outcome()).isEqualTo(LeasePreflight.Outcome.READY);
    assertThat(result.outcome().ready()).isTrue();
    assertThat(server.requests())
        .extracting(FakeKubernetesApiServer.RecordedRequest::method)
        .containsExactly("GET");
    assertThat(server.handlerErrors()).isEmpty();
  }

  @Test
  void run_whenLeaseIsBare_patchesEpochRecordAndReturnsInitialized() {
    var bare = lease().build();
    server.reply("GET", LEASE_PATH, 200, bare);
    server.reply("PATCH", LEASE_PATH, 200, bare);

    var result = preflight.run();

    assertThat(result.outcome()).isEqualTo(LeasePreflight.Outcome.INITIALIZED);
    assertThat(result.outcome().ready()).isTrue();
    assertThat(server.requests())
        .extracting(FakeKubernetesApiServer.RecordedRequest::method)
        .containsExactly("GET", "PATCH");
    var patch = server.requests().getLast();
    assertThat(patch.header("Content-Type"))
        .hasValueSatisfying(value -> assertThat(value).startsWith("application/merge-patch+json"));
    assertThat(patch.body())
        .contains(
            "\"resourceVersion\":\"1\"",
            "\"leaseDurationSeconds\":30",
            "\"leaseTransitions\":0",
            "\"acquireTime\":\"1970-01-01T00:00:00",
            "\"renewTime\":\"1970-01-01T00:00:00")
        .doesNotContain("holderIdentity");
    assertThat(server.handlerErrors()).isEmpty();
  }

  @Test
  void run_whenLeaseMissing_returnsLeaseMissingWithoutCreating() {
    var result = preflight.run();

    assertThat(result.outcome()).isEqualTo(LeasePreflight.Outcome.LEASE_MISSING);
    assertThat(result.outcome().ready()).isFalse();
    assertThat(server.requests())
        .singleElement()
        .satisfies(
            request -> {
              assertThat(request.method()).isEqualTo("GET");
              assertThat(request.path()).isEqualTo(LEASE_PATH);
            });
  }

  @Test
  void run_whenForbidden_returnsForbidden() {
    server.reply(
        "GET",
        LEASE_PATH,
        403,
        FakeKubernetesApiServer.failureStatus(403, "Forbidden", "leases is forbidden"));

    var result = preflight.run();

    assertThat(result.outcome()).isEqualTo(LeasePreflight.Outcome.FORBIDDEN);
    assertThat(result.detail()).startsWith("HTTP 403");
    assertThat(server.requestCount()).isEqualTo(1);
  }

  @Test
  void run_whenInitializationConflicts_returnsConflict() {
    server.reply("GET", LEASE_PATH, 200, lease().build());
    server.reply(
        "PATCH",
        LEASE_PATH,
        409,
        FakeKubernetesApiServer.failureStatus(409, "Conflict", "the object has been modified"));

    var result = preflight.run();

    assertThat(result.outcome()).isEqualTo(LeasePreflight.Outcome.CONFLICT);
    assertThat(result.outcome().ready()).isFalse();
    assertThat(result.detail()).startsWith("HTTP 409");
    assertThat(server.requests())
        .extracting(FakeKubernetesApiServer.RecordedRequest::method)
        .containsExactly("GET", "PATCH");
  }

  @Test
  void run_whenApiFails_returnsApiError() {
    server.reply(
        "GET",
        LEASE_PATH,
        500,
        FakeKubernetesApiServer.failureStatus(500, "InternalError", "etcd unavailable"));

    var result = preflight.run();

    assertThat(result.outcome()).isEqualTo(LeasePreflight.Outcome.API_ERROR);
    assertThat(result.detail()).startsWith("HTTP 500");
    assertThat(server.requestCount()).isEqualTo(1);
  }

  @Test
  void run_whenApiServerIsUnreachable_namesTheTransportFailure() throws IOException {
    int closedPort;
    try (var socket = new ServerSocket(0, 0, InetAddress.getLoopbackAddress())) {
      closedPort = socket.getLocalPort();
    }
    var settings = serviceAccount.settings("http://127.0.0.1:" + closedPort + "/");

    try (var unreachable = new KubernetesLeaseClientFactory(settings, clock).createClient()) {
      var result =
          new LeasePreflight(unreachable, NAMESPACE, LEASE_NAME, Duration.ofSeconds(30)).run();

      assertThat(result.outcome()).isEqualTo(LeasePreflight.Outcome.API_ERROR);
      // fabric8 reports this as code -1 with a generic message; the detail names the real error.
      assertThat(result.detail())
          .startsWith("no HTTP response: ")
          .contains("ConnectException")
          .doesNotContain("HTTP -1");
      assertThat(result.cause()).isNotNull();
    }
  }

  private static LeaseBuilder lease() {
    return new LeaseBuilder()
        .withNewMetadata()
        .withName(LEASE_NAME)
        .withNamespace(NAMESPACE)
        .withResourceVersion("1")
        .endMetadata();
  }
}
