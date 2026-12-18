// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.sdk.technical.leadership.LeadershipProperties;
import com.opencop.core.sdk.technical.leadership.MutableClock;
import io.fabric8.kubernetes.api.model.coordination.v1.Lease;
import io.fabric8.kubernetes.api.model.coordination.v1.LeaseBuilder;
import io.fabric8.kubernetes.client.ConfigBuilder;
import io.fabric8.kubernetes.client.KubernetesClient;
import io.fabric8.kubernetes.client.KubernetesClientBuilder;
import io.fabric8.kubernetes.client.KubernetesClientException;
import io.fabric8.kubernetes.client.dsl.Resource;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.slf4j.LoggerFactory;

class KubernetesLeaseClientFactoryTest {

  private static final String NAMESPACE = "opencop-test";
  private static final String FABRIC8_HTTP_LOGGER =
      "io.fabric8.kubernetes.client.http.HttpLoggingInterceptor";
  private static final String LEASE_PATH =
      "/apis/coordination.k8s.io/v1/namespaces/opencop-test/leases/opencop-core-leader";

  @TempDir Path dir;

  private final MutableClock clock = new MutableClock(Instant.parse("2026-09-23T12:00:00Z"));
  private FakeKubernetesApiServer server;
  private ServiceAccountFixture serviceAccount;

  @BeforeEach
  void startServer() {
    server = FakeKubernetesApiServer.start();
    serviceAccount = ServiceAccountFixture.create(dir, "first-token", NAMESPACE);
  }

  @AfterEach
  void stopServer() {
    server.close();
  }

  @Test
  void new_whenTokenMissing_failsNamingServiceAccountDir() throws IOException {
    Files.delete(dir.resolve("token"));

    assertThatThrownBy(() -> new KubernetesLeaseClientFactory(settings(), clock))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("opencop.leadership.kubernetes.service-account-dir")
        .hasMessageContaining(dir.resolve("token").toString());
  }

  @Test
  void new_whenCaCertificateMissing_failsNamingServiceAccountDir() throws IOException {
    Files.delete(dir.resolve("ca.crt"));

    assertThatThrownBy(() -> new KubernetesLeaseClientFactory(settings(), clock))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("opencop.leadership.kubernetes.service-account-dir")
        .hasMessageContaining(dir.resolve("ca.crt").toString());
  }

  @Test
  void new_whenNamespaceNeitherConfiguredNorMounted_failsNamingNamespace() throws IOException {
    Files.delete(dir.resolve("namespace"));

    assertThatThrownBy(() -> new KubernetesLeaseClientFactory(settings(), clock))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("opencop.leadership.kubernetes.namespace");
  }

  @Test
  void namespace_whenConfigured_overridesMountedFile() {
    var mounted = settings();
    var configured =
        new LeadershipProperties.Kubernetes(
            mounted.leaseName(),
            "configured-namespace",
            mounted.serviceAccountDir(),
            mounted.apiServerUrl(),
            mounted.leaseDuration(),
            mounted.renewDeadline(),
            mounted.retryPeriod(),
            mounted.reacquireBackoff());

    assertThat(new KubernetesLeaseClientFactory(mounted, clock).namespace()).isEqualTo(NAMESPACE);
    assertThat(new KubernetesLeaseClientFactory(configured, clock).namespace())
        .isEqualTo("configured-namespace");
  }

  @Test
  void createClient_usesJdkHttpClientWithoutAutoConfiguration() {
    try (var client = new KubernetesLeaseClientFactory(settings(), clock).createClient()) {
      assertThat(client.getHttpClient().getClass().getName()).contains("jdkhttp");
      var configuration = client.getConfiguration();
      assertThat(configuration.getAutoConfigure()).isFalse();
      assertThat(configuration.getRequestRetryBackoffLimit()).isZero();
      assertThat(configuration.getConnectionTimeout()).isEqualTo(3_000);
      assertThat(configuration.getRequestTimeout()).isEqualTo(3_000);
      assertThat(configuration.getNamespace()).isEqualTo(NAMESPACE);
      assertThat(configuration.getMasterUrl()).startsWith(server.url());
    }
  }

  @Test
  void createClient_withFabric8HttpLoggingAtTrace_neverLogsTheToken() {
    var logger = (Logger) LoggerFactory.getLogger(FABRIC8_HTTP_LOGGER);
    var previousLevel = logger.getLevel();
    var appender = new ListAppender<ILoggingEvent>();
    appender.list = new CopyOnWriteArrayList<>();
    appender.start();
    logger.addAppender(appender);
    logger.setLevel(Level.TRACE);
    try {
      // Control: a plain fabric8 client logs request headers at this level, token included, so
      // the assertion on the factory's client below cannot pass vacuously.
      var plainConfig =
          new ConfigBuilder()
              .withAutoConfigure(false)
              .withMasterUrl(server.url())
              .withOauthToken("control-token")
              .build();
      try (var plain = new KubernetesClientBuilder().withConfig(plainConfig).build()) {
        assertThat(leaseIn(plain).get()).isNull();
      }
      assertThat(loggedMessages(appender)).anyMatch(message -> message.contains("control-token"));
      appender.list.clear();

      try (var client = new KubernetesLeaseClientFactory(settings(), clock).createClient()) {
        assertThat(leaseIn(client).get()).isNull();
      }

      assertThat(server.requests())
          .extracting(request -> request.header("Authorization").orElse(""))
          .contains("Bearer first-token");
      assertThat(loggedMessages(appender))
          .noneMatch(message -> message.contains("first-token") || message.contains("Bearer"));
    } finally {
      logger.setLevel(previousLevel);
      logger.detachAppender(appender);
    }
  }

  @Test
  void createClient_sendsRotatedTokenOnNextRequest() {
    try (var client = new KubernetesLeaseClientFactory(settings(), clock).createClient()) {
      var lease =
          client.resources(Lease.class).inNamespace(NAMESPACE).withName("opencop-core-leader");
      assertThat(lease.get()).isNull();
      serviceAccount.writeToken("second-token");
      assertThat(lease.get()).isNull();
    }

    assertThat(server.requests())
        .extracting(request -> request.header("Authorization").orElse(""))
        .containsExactly("Bearer first-token", "Bearer second-token");
    assertThat(server.handlerErrors()).isEmpty();
  }

  @Test
  void createClient_doesNotRetryFailedRequests() {
    server.reply(
        "GET",
        LEASE_PATH,
        500,
        FakeKubernetesApiServer.failureStatus(500, "InternalError", "scripted failure"));
    server.reply(
        "GET",
        LEASE_PATH,
        200,
        new LeaseBuilder()
            .withNewMetadata()
            .withName("opencop-core-leader")
            .withNamespace(NAMESPACE)
            .withResourceVersion("1")
            .endMetadata()
            .build());

    try (var client = new KubernetesLeaseClientFactory(settings(), clock).createClient()) {
      var lease =
          client.resources(Lease.class).inNamespace(NAMESPACE).withName("opencop-core-leader");
      assertThatThrownBy(lease::get)
          .isInstanceOfSatisfying(
              KubernetesClientException.class, e -> assertThat(e.getCode()).isEqualTo(500));
    }

    assertThat(server.requestCount()).isEqualTo(1);
  }

  @Test
  void tokenProvider_whenFileBecomesUnreadable_keepsLastReadableToken() throws IOException {
    var tokenFile = dir.resolve("token");
    var provider =
        new KubernetesLeaseClientFactory.MountedServiceAccountToken(
            tokenFile, "first-token", clock);
    assertThat(provider.getToken()).isEqualTo("first-token");
    serviceAccount.writeToken("second-token");
    assertThat(provider.getToken()).isEqualTo("second-token");

    Files.writeString(tokenFile, "  \n");
    assertThat(provider.getToken()).isEqualTo("second-token");
    Files.delete(tokenFile);
    assertThat(provider.getToken()).isEqualTo("second-token");
    clock.advance(Duration.ofMinutes(2));
    assertThat(provider.getToken()).isEqualTo("second-token");
  }

  /**
   * {@code sdk} excludes Jackson 2 YAML so no service gains a YAML HTTP message converter. This
   * proves the jar is absent here; the fixture-based failure-path tests (HTTP 403, 404, 409, 500
   * and PATCH in this class and {@code LeasePreflightTest}) are the proof that fabric8's Lease path
   * links without it.
   */
  @Test
  void classpath_withoutJackson2Yaml_loadsNoYamlFactory() {
    assertThatThrownBy(() -> Class.forName("com.fasterxml.jackson.dataformat.yaml.YAMLFactory"))
        .isInstanceOf(ClassNotFoundException.class);
  }

  private LeadershipProperties.Kubernetes settings() {
    return serviceAccount.settings(server.url());
  }

  private static Resource<Lease> leaseIn(KubernetesClient client) {
    return client.resources(Lease.class).inNamespace(NAMESPACE).withName("opencop-core-leader");
  }

  private static List<String> loggedMessages(ListAppender<ILoggingEvent> appender) {
    return appender.list.stream().map(ILoggingEvent::getFormattedMessage).toList();
  }
}
