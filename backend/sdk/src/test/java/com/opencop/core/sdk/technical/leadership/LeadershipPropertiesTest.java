// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;

class LeadershipPropertiesTest {

  @Test
  void bind_withOnlyRole_appliesStaticModeAndKubernetesDefaults() {
    var properties = bind(Map.of("opencop.leadership.role", "core"));

    assertThat(properties.role()).isEqualTo(new LeadershipRole("core"));
    assertThat(properties.mode()).isEqualTo(LeadershipProperties.Mode.STATIC);
    var kubernetes = properties.kubernetes();
    assertThat(kubernetes.leaseName()).isEqualTo("opencop-core-leader");
    assertThat(kubernetes.namespace()).isNull();
    assertThat(kubernetes.serviceAccountDir())
        .isEqualTo(Path.of("/var/run/secrets/kubernetes.io/serviceaccount"));
    assertThat(kubernetes.apiServerUrl()).isEqualTo(URI.create("https://kubernetes.default.svc"));
    assertThat(kubernetes.leaseDuration()).isEqualTo(Duration.ofSeconds(30));
    assertThat(kubernetes.renewDeadline()).isEqualTo(Duration.ofSeconds(20));
    assertThat(kubernetes.retryPeriod()).isEqualTo(Duration.ofSeconds(5));
    assertThat(kubernetes.reacquireBackoff()).isEqualTo(Duration.ofSeconds(3));
  }

  @Test
  void bind_withKubernetesMode_bindsLowercaseModeValue() {
    var properties =
        bind(
            Map.of(
                "opencop.leadership.role", "processor", "opencop.leadership.mode", "kubernetes"));

    assertThat(properties.mode()).isEqualTo(LeadershipProperties.Mode.KUBERNETES);
    assertThat(properties.kubernetes().leaseName()).isEqualTo("opencop-processor-leader");
  }

  @Test
  void bind_withExplicitLeaseNameAndNamespace_keepsExplicitValues() {
    var properties =
        bind(
            Map.of(
                "opencop.leadership.role", "core",
                "opencop.leadership.kubernetes.lease-name", "custom-leader",
                "opencop.leadership.kubernetes.namespace", "opencop-prod",
                "opencop.leadership.kubernetes.service-account-dir", "/tmp/sa",
                "opencop.leadership.kubernetes.api-server-url", "http://127.0.0.1:6443/"));

    assertThat(properties.kubernetes().leaseName()).isEqualTo("custom-leader");
    assertThat(properties.kubernetes().namespace()).isEqualTo("opencop-prod");
    assertThat(properties.kubernetes().serviceAccountDir()).isEqualTo(Path.of("/tmp/sa"));
    assertThat(properties.kubernetes().apiServerUrl())
        .isEqualTo(URI.create("http://127.0.0.1:6443/"));
  }

  @Test
  void bind_withHttpApiServerUrlToLoopbackAddress_accepts() {
    for (var url :
        new String[] {
          "http://localhost:8001/",
          "http://127.0.0.1:6443/",
          "http://127.3.2.1/",
          "http://[::1]:6443/"
        }) {
      var properties =
          bind(
              Map.of(
                  "opencop.leadership.role",
                  "core",
                  "opencop.leadership.kubernetes.api-server-url",
                  url));

      assertThat(properties.kubernetes().apiServerUrl()).isEqualTo(URI.create(url));
    }
  }

  @Test
  void bind_withHttpApiServerUrlToAnyOtherHost_failsNamingApiServerUrl() {
    // A plain http URL sends the service-account token in cleartext, so only loopback is allowed.
    for (var url :
        new String[] {
          "http://kubernetes.default.svc",
          "http://10.0.0.1:6443/",
          "http://localhost.example.com/",
          "http://[::2]:6443/"
        }) {
      assertThatThrownBy(
              () ->
                  bind(
                      Map.of(
                          "opencop.leadership.role",
                          "core",
                          "opencop.leadership.kubernetes.api-server-url",
                          url)))
          .as(url)
          .hasStackTraceContaining("opencop.leadership.kubernetes.api-server-url")
          .hasStackTraceContaining("http to a loopback address");
    }
  }

  @Test
  void bind_withBlankNamespace_treatsNamespaceAsUnset() {
    var properties =
        bind(
            Map.of(
                "opencop.leadership.role",
                "core",
                "opencop.leadership.kubernetes.namespace",
                "  ",
                "opencop.leadership.kubernetes.lease-name",
                " "));

    assertThat(properties.kubernetes().namespace()).isNull();
    assertThat(properties.kubernetes().leaseName()).isEqualTo("opencop-core-leader");
  }

  @Test
  void bind_whenRenewDeadlineNotShorterThanLeaseDuration_failsNamingRenewDeadline() {
    var values = new HashMap<String, String>();
    values.put("opencop.leadership.role", "core");
    values.put("opencop.leadership.kubernetes.lease-duration", "30s");
    values.put("opencop.leadership.kubernetes.renew-deadline", "30s");

    assertThatThrownBy(() -> bind(values))
        .hasStackTraceContaining("opencop.leadership.kubernetes.renew-deadline")
        .hasStackTraceContaining("opencop.leadership.kubernetes.lease-duration");
  }

  @Test
  void bind_whenRenewDeadlineTooCloseToRetryPeriod_failsNamingRetryPeriod() {
    var values = new HashMap<String, String>();
    values.put("opencop.leadership.role", "core");
    values.put("opencop.leadership.kubernetes.renew-deadline", "10s");
    values.put("opencop.leadership.kubernetes.retry-period", "5s");

    assertThatThrownBy(() -> bind(values))
        .hasStackTraceContaining("opencop.leadership.kubernetes.renew-deadline")
        .hasStackTraceContaining("opencop.leadership.kubernetes.retry-period");
  }

  @Test
  void bind_whenRenewDeadlineIsPositiveButBelowOneMillisecond_failsNamingRenewDeadline() {
    var values = new HashMap<String, String>();
    values.put("opencop.leadership.role", "core");
    values.put("opencop.leadership.kubernetes.renew-deadline", "PT0.0005S");

    assertThatThrownBy(() -> bind(values))
        .hasStackTraceContaining("opencop.leadership.kubernetes.renew-deadline")
        .hasStackTraceContaining("at least 1ms");
  }

  @Test
  void bind_whenRetryPeriodIsPositiveButBelowOneMillisecond_failsNamingRetryPeriod() {
    var values = new HashMap<String, String>();
    values.put("opencop.leadership.role", "core");
    values.put("opencop.leadership.kubernetes.retry-period", "PT0.0005S");

    assertThatThrownBy(() -> bind(values))
        .hasStackTraceContaining("opencop.leadership.kubernetes.retry-period")
        .hasStackTraceContaining("at least 1ms");
  }

  @Test
  void bind_withOneMillisecondRetryPeriodAndCompatibleRenewDeadline_succeeds() {
    var properties =
        bind(
            Map.of(
                "opencop.leadership.role", "core",
                "opencop.leadership.kubernetes.retry-period", "PT0.001S",
                "opencop.leadership.kubernetes.renew-deadline", "PT0.004S"));

    assertThat(properties.kubernetes().retryPeriod()).isEqualTo(Duration.ofMillis(1));
    assertThat(properties.kubernetes().renewDeadline()).isEqualTo(Duration.ofMillis(4));
  }

  @Test
  void bind_whenLeaseDurationHasFractionalSeconds_failsNamingLeaseDuration() {
    var values = new HashMap<String, String>();
    values.put("opencop.leadership.role", "core");
    values.put("opencop.leadership.kubernetes.lease-duration", "30500ms");

    assertThatThrownBy(() -> bind(values))
        .hasStackTraceContaining("opencop.leadership.kubernetes.lease-duration");
  }

  @Test
  void bind_whenLeaseDurationExceedsKubernetesIntegerRange_failsNamingLeaseDuration() {
    var values = new HashMap<String, String>();
    values.put("opencop.leadership.role", "core");
    values.put("opencop.leadership.kubernetes.lease-duration", "2147483648s");

    assertThatThrownBy(() -> bind(values))
        .hasStackTraceContaining("opencop.leadership.kubernetes.lease-duration")
        .hasStackTraceContaining("2147483647");
  }

  @Test
  void bind_whenReacquireBackoffIsZero_failsNamingReacquireBackoff() {
    var values = new HashMap<String, String>();
    values.put("opencop.leadership.role", "core");
    values.put("opencop.leadership.kubernetes.reacquire-backoff", "0s");

    assertThatThrownBy(() -> bind(values))
        .hasStackTraceContaining("opencop.leadership.kubernetes.reacquire-backoff");
  }

  @Test
  void bind_whenRoleIsNotALowercaseName_failsNamingRole() {
    assertThatThrownBy(() -> bind(Map.of("opencop.leadership.role", "Core_Service")))
        .hasStackTraceContaining("opencop.leadership.role must be 1-40 lowercase letters");
  }

  private static LeadershipProperties bind(Map<String, String> values) {
    return new Binder(new MapConfigurationPropertySource(values))
        .bind("opencop.leadership", Bindable.of(LeadershipProperties.class))
        .get();
  }
}
