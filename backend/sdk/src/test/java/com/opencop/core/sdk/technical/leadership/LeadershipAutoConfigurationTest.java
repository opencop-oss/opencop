// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import com.opencop.core.sdk.technical.leadership.kubernetes.FakeKubernetesApiServer;
import com.opencop.core.sdk.technical.leadership.kubernetes.LeaseLeadership;
import com.opencop.core.sdk.technical.leadership.kubernetes.ServiceAccountFixture;
import io.micrometer.core.instrument.MeterRegistry;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.NoSuchBeanDefinitionException;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.context.annotation.ImportCandidates;
import org.springframework.boot.micrometer.metrics.autoconfigure.MetricsAutoConfiguration;
import org.springframework.boot.micrometer.metrics.autoconfigure.export.simple.SimpleMetricsExportAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.ApplicationListener;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.event.ContextRefreshedEvent;
import org.springframework.core.env.StandardEnvironment;

/**
 * Synthetic consumer contexts for the SDK leadership auto-configuration and selected supporting
 * Boot auto-configurations; they do not demonstrate application adoption.
 */
class LeadershipAutoConfigurationTest {

  private final ApplicationContextRunner runner =
      new ApplicationContextRunner()
          .withInitializer(
              context -> {
                // Assertions must not inherit a developer's shell leadership settings.
                var sources = context.getEnvironment().getPropertySources();
                sources.remove(StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME);
                sources.remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
              })
          .withConfiguration(
              AutoConfigurations.of(
                  LeadershipAutoConfiguration.class,
                  MetricsAutoConfiguration.class,
                  SimpleMetricsExportAutoConfiguration.class));

  @Test
  void autoConfiguration_withoutRole_contributesNoCoordinator() {
    runner
        .withPropertyValues("opencop.leadership.mode=kubernetes")
        .run(
            context -> {
              assertThat(context).hasNotFailed();
              assertThat(context).doesNotHaveBean(LeadershipCoordinator.class);
              assertThat(context).doesNotHaveBean(LeadershipProperties.class);
            });
  }

  @Test
  void autoConfiguration_inStaticMode_grantsOnceBeforeContextRefreshed() {
    var recorder = new AtomicReference<RecordingLeadershipListener>();
    runner
        .withUserConfiguration(ListenerConfiguration.class)
        .withPropertyValues("opencop.leadership.role=core")
        .run(
            context -> {
              assertThat(context).hasNotFailed();
              var coordinator = context.getBean(LeadershipCoordinator.class);
              assertThat(coordinator).isInstanceOf(StaticLeadership.class);
              assertThat(coordinator.isLeader()).isTrue();
              assertThat(coordinator.term()).isEqualTo(1);
              assertThat(context.getBean(Timeline.class).events())
                  .containsExactly("1:granted", "2:refreshed");
              recorder.set(context.getBean(RecordingLeadershipListener.class));
              var grant = recorder.get().nextGrant();
              assertThat(grant.term()).isEqualTo(1);
              recorder.get().assertQuietFor(Duration.ofMillis(200));
            });

    // The runner closed the context: the grant is followed by its SHUTDOWN revoke.
    var revocation = recorder.get().nextRevocation();
    assertThat(revocation.term()).isEqualTo(1);
    assertThat(revocation.reason()).isEqualTo(LeadershipRevocation.Reason.SHUTDOWN);
  }

  @Test
  void autoConfiguration_inStaticMode_staysLeadingAcrossContextPauseAndRestart() {
    runner
        .withUserConfiguration(ListenerConfiguration.class)
        .withPropertyValues("opencop.leadership.role=core")
        .run(
            context -> {
              var coordinator = context.getBean(LeadershipCoordinator.class);
              var recorder = context.getBean(RecordingLeadershipListener.class);
              recorder.nextGrant();

              context.getSourceApplicationContext().pause();
              context.getSourceApplicationContext().restart();

              assertThat(coordinator.state()).isEqualTo(LeadershipState.LEADING);
              assertThat(coordinator.term()).isEqualTo(1);
              recorder.assertQuietFor(Duration.ofMillis(300));
            });
  }

  @Test
  void autoConfiguration_inKubernetesModeWithoutToken_failsNamingServiceAccountDir(
      @TempDir Path emptyServiceAccountDir) {
    runner
        .withPropertyValues(
            "opencop.leadership.role=core",
            "opencop.leadership.mode=kubernetes",
            "opencop.leadership.kubernetes.service-account-dir=" + emptyServiceAccountDir)
        .run(
            context -> {
              assertThat(context).hasFailed();
              assertThat(context.getStartupFailure())
                  .hasStackTraceContaining("opencop.leadership.kubernetes.service-account-dir");
            });
  }

  @Test
  void autoConfiguration_withInvalidTimings_failsNamingProperty() {
    runner
        .withPropertyValues(
            "opencop.leadership.role=core", "opencop.leadership.kubernetes.renew-deadline=40s")
        .run(
            context -> {
              assertThat(context).hasFailed();
              assertThat(context.getStartupFailure())
                  .hasStackTraceContaining("opencop.leadership.kubernetes.renew-deadline");
            });
  }

  @Test
  void autoConfiguration_inKubernetesModeWithMissingLease_startsWaitingAndNeverGrants(
      @TempDir Path dir) {
    // Nothing scripted: every Lease GET is a 404.
    try (var server = FakeKubernetesApiServer.start()) {
      var serviceAccount = ServiceAccountFixture.create(dir, "missing-lease-token", "opencop-test");
      runner
          .withUserConfiguration(ListenerConfiguration.class)
          .withPropertyValues(
              "opencop.leadership.role=core",
              "opencop.leadership.mode=kubernetes",
              "opencop.leadership.kubernetes.service-account-dir=" + serviceAccount.dir(),
              "opencop.leadership.kubernetes.api-server-url=" + server.url(),
              "opencop.leadership.kubernetes.reacquire-backoff=50ms")
          .run(
              context -> {
                assertThat(context).hasNotFailed();
                var coordinator = context.getBean(LeadershipCoordinator.class);
                assertThat(coordinator).isInstanceOf(LeaseLeadership.class);
                var registry = context.getBean(MeterRegistry.class);
                await().atMost(Duration.ofSeconds(5)).until(() -> leaseMissingCount(registry) >= 1);
                assertThat(coordinator.state()).isEqualTo(LeadershipState.WAITING);
                assertThat(coordinator.isLeader()).isFalse();
                context
                    .getBean(RecordingLeadershipListener.class)
                    .assertQuietFor(Duration.ofMillis(300));
                assertThat(context.getBean(Timeline.class).events()).containsExactly("1:refreshed");
              });
      assertThat(server.requests())
          .isNotEmpty()
          .extracting(FakeKubernetesApiServer.RecordedRequest::method)
          .containsOnly("GET");
      assertThat(server.handlerErrors()).isEmpty();
    }
  }

  @Test
  void autoConfiguration_withSubMillisecondRetryPeriod_failsBeforeKubernetesRequests(
      @TempDir Path dir) {
    try (var server = FakeKubernetesApiServer.start()) {
      var serviceAccount =
          ServiceAccountFixture.create(dir, "invalid-timing-token", "opencop-test");
      runner
          .withPropertyValues(
              "opencop.leadership.role=core",
              "opencop.leadership.mode=kubernetes",
              "opencop.leadership.kubernetes.service-account-dir=" + serviceAccount.dir(),
              "opencop.leadership.kubernetes.api-server-url=" + server.url(),
              "opencop.leadership.kubernetes.retry-period=PT0.0005S")
          .run(
              context -> {
                assertThat(context).hasFailed();
                assertThat(context.getStartupFailure())
                    .hasStackTraceContaining("opencop.leadership.kubernetes.retry-period")
                    .hasStackTraceContaining("at least 1ms");
              });

      assertThat(server.requests()).isEmpty();
      assertThat(server.handlerErrors()).isEmpty();
    }
  }

  @Test
  void autoConfiguration_withUserCoordinator_backsOff() {
    var custom = new FixedCoordinator();
    runner
        .withBean(LeadershipCoordinator.class, () -> custom)
        .withPropertyValues("opencop.leadership.role=core")
        .run(
            context -> {
              assertThat(context).hasNotFailed();
              assertThat(context).hasSingleBean(LeadershipCoordinator.class);
              assertThat(context.getBean(LeadershipCoordinator.class)).isSameAs(custom);
              assertThat(context).doesNotHaveBean(AbstractLeadershipCoordinator.class);
            });
  }

  @Test
  void autoConfiguration_withoutMeterRegistry_failsInsteadOfLosingTelemetry() {
    new ApplicationContextRunner()
        .withConfiguration(AutoConfigurations.of(LeadershipAutoConfiguration.class))
        .withPropertyValues("opencop.leadership.role=core")
        .run(
            context -> {
              assertThat(context).hasFailed();
              assertThat(context.getStartupFailure())
                  .hasRootCauseInstanceOf(NoSuchBeanDefinitionException.class);
            });
  }

  @Test
  void autoConfiguration_isDiscoverableThroughProductionMetadata() {
    var candidates = ImportCandidates.load(AutoConfiguration.class, getClass().getClassLoader());

    assertThat(candidates).contains(LeadershipAutoConfiguration.class.getName());
  }

  private static double leaseMissingCount(MeterRegistry registry) {
    var counter =
        registry
            .find("opencop_leadership_preflight_failures_total")
            .tags("reason", "lease_missing", "role", "core", "mode", "kubernetes")
            .counter();
    return counter == null ? 0 : counter.count();
  }

  /** Numbered events shared by the leadership listener and the refresh listener. */
  static final class Timeline {

    private final AtomicInteger sequence = new AtomicInteger();
    private final List<String> events = new CopyOnWriteArrayList<>();

    void append(String event) {
      events.add(sequence.incrementAndGet() + ":" + event);
    }

    List<String> events() {
      return List.copyOf(events);
    }
  }

  /** A synthetic consumer registering a listener with the coordinator. */
  @Configuration(proxyBeanMethods = false)
  static class ListenerConfiguration {

    @Bean
    Timeline timeline() {
      return new Timeline();
    }

    @Bean
    RecordingLeadershipListener leadershipListener(
        LeadershipCoordinator coordinator, Timeline timeline) {
      var recorder = new RecordingLeadershipListener();
      coordinator.addListener(
          new LeadershipListener() {
            @Override
            public void onGranted(LeadershipGrant grant) {
              timeline.append("granted");
              recorder.onGranted(grant);
            }

            @Override
            public void onRevoked(LeadershipRevocation revocation) {
              timeline.append("revoked");
              recorder.onRevoked(revocation);
            }
          });
      return recorder;
    }

    @Bean
    ApplicationListener<ContextRefreshedEvent> refreshTimeline(Timeline timeline) {
      return _ -> timeline.append("refreshed");
    }
  }

  /** An application's own coordinator. */
  private static final class FixedCoordinator implements LeadershipCoordinator {

    @Override
    public LeadershipRole role() {
      return new LeadershipRole("core");
    }

    @Override
    public LeadershipState state() {
      return LeadershipState.LEADING;
    }

    @Override
    public int term() {
      return 1;
    }

    @Override
    public boolean isLeading(int term) {
      return term == 1;
    }

    @Override
    public void addListener(LeadershipListener listener) {
      // Not under test.
    }
  }
}
