// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.ports.usecase.connection.byod.ByodReconciliation;
import com.opencop.core.api.general.ports.usecase.source.AutoStartResult;
import com.opencop.core.api.general.ports.usecase.source.DataSourceAutoStart;
import com.opencop.core.api.general.technical.config.DataSourceStartupCoordinator.AutoStartStatus;
import com.opencop.core.api.general.technical.leadership.LeaderStartupWork;
import com.opencop.core.sdk.model.connect.ConnectInstanceInfo;
import com.opencop.core.sdk.ports.gateway.api.ConnectInstanceResolver;
import com.opencop.core.sdk.technical.leadership.LeadershipAutoConfiguration;
import com.opencop.core.sdk.technical.leadership.LeadershipCoordinator;
import com.opencop.core.sdk.technical.leadership.StaticLeadership;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Stream;
import org.jspecify.annotations.NonNull;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.context.annotation.ImportCandidates;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.ApplicationListener;
import org.springframework.context.event.ContextRefreshedEvent;
import org.springframework.core.env.PropertySource;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;

/**
 * Assembles Core's leader startup work with the real sdk leadership auto-configuration and Core's
 * shipped application.yml, and shows what Compose gets: a static grant during context refresh that
 * only records itself, and boot-time work that runs from Core's leader startup runner.
 *
 * <p>{@link ApplicationContextRunner} has no runner phase, so the tests call the {@link
 * ApplicationRunner} bean themselves, as {@code SpringApplication} does after the refresh.
 */
class CoreLeadershipContextTest {

  private final ByodReconciliation byod = mock(ByodReconciliation.class);
  private final DataSourceAutoStart autoStartService = mock(DataSourceAutoStart.class);
  private final ConnectInstanceResolver resolver = mock(ConnectInstanceResolver.class);

  private final ApplicationContextRunner runner =
      new ApplicationContextRunner()
          .withInitializer(
              context -> {
                // Core's shipped configuration only: no developer shell setting may leak in.
                var sources = context.getEnvironment().getPropertySources();
                sources.remove(StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME);
                sources.remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
                sources.addLast(coreApplicationYaml());
              })
          .withConfiguration(AutoConfigurations.of(LeadershipAutoConfiguration.class))
          .withUserConfiguration(DataSourceAutoStartConfig.class)
          .withBean(MeterRegistry.class, SimpleMeterRegistry::new);

  @Test
  void coreContext_withShippedConfiguration_runsStartupWorkFromTheRunnerAfterRefresh() {
    var timeline = new CopyOnWriteArrayList<String>();
    doAnswer(_ -> appendStep(timeline, "byod")).when(byod).reconcile();
    var routable = List.of(connectInfo("connect-1"));
    when(resolver.getRoutableInstancesForStartup(any(), eq(1))).thenReturn(routable);
    when(autoStartService.autoStartEnabledDataSources(routable))
        .thenReturn(new AutoStartResult(1, 0, 1));

    withCoreBeans()
        .withBean(RefreshRecorder.class, () -> new RefreshRecorder(timeline))
        .run(
            context -> {
              assertThat(context).hasNotFailed();
              var coordinator = context.getBean(LeadershipCoordinator.class);
              assertThat(coordinator).isInstanceOf(StaticLeadership.class);
              assertThat(coordinator.role().name()).isEqualTo("core");
              assertThat(coordinator.isLeader()).isTrue();
              assertThat(coordinator.term()).isEqualTo(1);
              var startup = context.getBean(DataSourceStartupCoordinator.class);
              // Granted during refresh, but nothing runs before the application runners.
              assertThat(timeline).containsExactly("refreshed");
              verifyNoInteractions(resolver, autoStartService);
              assertThat(startup.autoStartStatus()).isEqualTo(AutoStartStatus.PENDING);

              context.getBean(ApplicationRunner.class).run(new DefaultApplicationArguments());

              assertThat(timeline).containsExactly("refreshed", "byod");
              awaitStatus(startup, AutoStartStatus.COMPLETED);
              var meters = context.getBean(MeterRegistry.class);
              assertThat(
                      meters
                          .get(LeaderStartupWork.BOOT_WORK_METER)
                          .tags("step", "byod", "outcome", "completed")
                          .counter()
                          .count())
                  .isEqualTo(1.0);
              verify(resolver).getRoutableInstancesForStartup(any(), eq(1));
              verify(resolver, never()).getRoutableInstances(any());
              verify(autoStartService).autoStartEnabledDataSources(routable);
            });

    verify(byod).reconcile();
  }

  @Test
  void coreContext_closedDuringConnectWait_abortsAutoStartWithoutPublishing() {
    var waiting = new CountDownLatch(1);
    when(resolver.getRoutableInstancesForStartup(any(), eq(1)))
        .thenAnswer(_ -> blockUntilInterrupted(waiting));
    var startup = new AtomicReference<DataSourceStartupCoordinator>();

    withCoreBeans()
        .run(
            context -> {
              assertThat(context).hasNotFailed();
              context.getBean(ApplicationRunner.class).run(new DefaultApplicationArguments());
              assertThat(waiting.await(5, TimeUnit.SECONDS)).isTrue();
              startup.set(context.getBean(DataSourceStartupCoordinator.class));
            });

    // Closing the context delivered the SHUTDOWN revoke while auto-start waited for Connect.
    awaitStatus(startup.get(), AutoStartStatus.ABORTED);
    verify(autoStartService, never()).autoStartEnabledDataSources(any());
  }

  @ParameterizedTest
  @MethodSource("returnedAutoStartFailureCases")
  void coreContext_whenReturnedAttemptIsPartialOrFailed_keepsActiveAndReportsOutcome(
      AutoStartResult result, AutoStartStatus expectedStatus, String expectedOutcome) {
    var routable = List.of(connectInfo("connect-1"));
    when(resolver.getRoutableInstancesForStartup(any(), eq(1))).thenReturn(routable);
    when(autoStartService.autoStartEnabledDataSources(routable)).thenReturn(result);

    withCoreBeans()
        .run(
            context -> {
              assertThat(context).hasNotFailed();
              assertThat(context.isActive()).isTrue();
              context.getBean(ApplicationRunner.class).run(new DefaultApplicationArguments());

              var startup = context.getBean(DataSourceStartupCoordinator.class);
              awaitStatus(startup, expectedStatus);
              assertThat(startup.isAutoStartResolved()).isTrue();
              assertThat(context.isActive()).isTrue();
              assertAutoStartOutcome(context.getBean(MeterRegistry.class), expectedOutcome);
            });

    verify(resolver).getRoutableInstancesForStartup(any(), eq(1));
    verify(autoStartService).autoStartEnabledDataSources(routable);
    verify(byod).reconcile();
  }

  @Test
  void leadershipAutoConfiguration_isRegisteredOnCoreClasspath() {
    var candidates = ImportCandidates.load(AutoConfiguration.class, getClass().getClassLoader());

    assertThat(candidates).contains(LeadershipAutoConfiguration.class.getName());
  }

  private ApplicationContextRunner withCoreBeans() {
    return runner
        .withBean(ByodReconciliation.class, () -> byod)
        .withBean(DataSourceAutoStart.class, () -> autoStartService)
        .withBean(ConnectInstanceResolver.class, () -> resolver);
  }

  private static PropertySource<?> coreApplicationYaml() {
    try {
      var sources =
          new YamlPropertySourceLoader()
              .load("coreApplicationYaml", new ClassPathResource("application.yml"));
      assertThat(sources)
          .singleElement()
          .satisfies(
              source ->
                  assertThat(
                          source.containsProperty(
                              "opencop.core.auto-start-enabled-data-sources-on-startup.enabled"))
                      .as("Core's own application.yml")
                      .isTrue());
      return sources.getFirst();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private static void awaitStatus(
      DataSourceStartupCoordinator startupCoordinator, AutoStartStatus expected) {
    await()
        .atMost(Duration.ofSeconds(5))
        .untilAsserted(() -> assertThat(startupCoordinator.autoStartStatus()).isEqualTo(expected));
  }

  private static Stream<Arguments> returnedAutoStartFailureCases() {
    return Stream.of(
        Arguments.of(new AutoStartResult(1, 1, 2), AutoStartStatus.PARTIAL, "partial"),
        Arguments.of(new AutoStartResult(0, 2, 2), AutoStartStatus.FAILED, "failed"));
  }

  private static void assertAutoStartOutcome(MeterRegistry meters, String expectedOutcome) {
    var autoStartMeters =
        meters.find(LeaderStartupWork.BOOT_WORK_METER).tag("step", "auto_start").meters();
    assertThat(autoStartMeters).hasSize(1);
    assertThat(autoStartMeters.iterator().next().getId().getTags())
        .extracting(tag -> tag.getKey())
        .containsExactlyInAnyOrder("step", "outcome");
    for (var outcome : List.of("completed", "partial", "failed", "skipped", "aborted")) {
      var counter =
          meters
              .find(LeaderStartupWork.BOOT_WORK_METER)
              .tags("step", "auto_start", "outcome", outcome)
              .counter();
      assertThat(counter == null ? 0 : counter.count())
          .as("auto_start outcome=%s", outcome)
          .isEqualTo(outcome.equals(expectedOutcome) ? 1.0 : 0.0);
    }
    var byodCompleted =
        meters
            .find(LeaderStartupWork.BOOT_WORK_METER)
            .tags("step", "byod", "outcome", "completed")
            .counter();
    assertThat(byodCompleted).isNotNull();
    assertThat(byodCompleted.count()).isEqualTo(1.0);
  }

  // Like the real Connect wait: an interrupt ends the wait, keeps the interrupt flag and returns
  // whatever partial worker list was found.
  private static List<ConnectInstanceInfo> blockUntilInterrupted(CountDownLatch waiting) {
    waiting.countDown();
    try {
      Thread.sleep(Duration.ofSeconds(30));
    } catch (InterruptedException _) {
      Thread.currentThread().interrupt();
    }
    return List.of(connectInfo("partial"));
  }

  private static Void appendStep(List<String> timeline, String step) {
    timeline.add(step);
    return null;
  }

  private static ConnectInstanceInfo connectInfo(String instanceId) {
    return new ConnectInstanceInfo(instanceId, Instant.now(), 0, instanceId + "-reg", 1);
  }

  static final class RefreshRecorder implements ApplicationListener<ContextRefreshedEvent> {

    private final List<String> timeline;

    RefreshRecorder(List<String> timeline) {
      this.timeline = timeline;
    }

    @Override
    public void onApplicationEvent(@NonNull ContextRefreshedEvent event) {
      timeline.add("refreshed");
    }
  }
}
