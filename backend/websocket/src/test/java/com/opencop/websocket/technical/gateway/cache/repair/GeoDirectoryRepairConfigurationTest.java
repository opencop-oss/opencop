// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.gateway.cache.repair;

import static org.assertj.core.api.Assertions.*;
import static org.awaitility.Awaitility.await;
import static org.mockito.Mockito.*;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.sdk.technical.gateway.cache.redis.RedisGeoDirectoryRepair;
import com.opencop.core.sdk.technical.leadership.LeadershipAutoConfiguration;
import com.opencop.core.sdk.technical.leadership.LeadershipCoordinator;
import com.opencop.core.sdk.technical.leadership.LeadershipGrant;
import com.opencop.core.sdk.technical.leadership.LeadershipListener;
import com.opencop.core.sdk.technical.leadership.LeadershipRevocation;
import com.opencop.core.sdk.technical.leadership.LeadershipRole;
import com.opencop.core.sdk.technical.leadership.LeadershipState;
import com.opencop.core.sdk.technical.leadership.ScriptedLeadership;
import com.opencop.core.sdk.technical.leadership.StaticLeadership;
import com.opencop.websocket.technical.spring.config.WebSocketSchedulers;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.jspecify.annotations.NonNull;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.ApplicationContextInitializer;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

class GeoDirectoryRepairConfigurationTest {
  private final ch.qos.logback.classic.Logger logger =
      (ch.qos.logback.classic.Logger) LoggerFactory.getLogger(GeoDirectoryRepairJob.class);
  private final ListAppender<ILoggingEvent> appender = new ListAppender<>();
  private final ScriptedLeadership leadership = new ScriptedLeadership("websocket");
  private final SimpleMeterRegistry registry = new SimpleMeterRegistry();

  @BeforeEach
  void captureJobLogs() {
    appender.list = new CopyOnWriteArrayList<>();
    appender.start();
    logger.addAppender(appender);
  }

  @AfterEach
  void stopCapturingJobLogs() {
    logger.detachAppender(appender);
    appender.stop();
  }

  @AfterEach
  void releaseLeadership() {
    leadership.destroy();
    registry.close();
    // Clears the flag so it cannot leak into later tests on this thread, and reports it.
    assertThat(Thread.interrupted()).as("interrupt flag left set on the test thread").isFalse();
  }

  private ApplicationContextRunner context() {
    var factory = mock(LettuceConnectionFactory.class);
    when(factory.isClusterAware()).thenReturn(true);
    return new ApplicationContextRunner()
        .withInitializer(
            context -> {
              // Hermetic: no leadership or Redis setting from the developer's shell leaks in.
              var sources = context.getEnvironment().getPropertySources();
              sources.remove(StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME);
              sources.remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
            })
        .withConfiguration(AutoConfigurations.of(LeadershipAutoConfiguration.class))
        .withUserConfiguration(GeoDirectoryRepairConfiguration.class)
        .withBean(LettuceConnectionFactory.class, () -> factory)
        .withBean(MeterRegistry.class, SimpleMeterRegistry::new)
        .withPropertyValues("opencop.leadership.role=websocket");
  }

  // Controlled repair adapter; the production job, scheduler and leadership wiring stay real.
  private static ApplicationContextInitializer<ConfigurableApplicationContext> replacingRepairWith(
      RedisGeoDirectoryRepair controlled) {
    return context ->
        context
            .getBeanFactory()
            .addBeanPostProcessor(
                new BeanPostProcessor() {
                  @Override
                  public @Nullable Object postProcessAfterInitialization(
                      @NonNull Object bean, @NonNull String name) {
                    return bean instanceof RedisGeoDirectoryRepair ? controlled : bean;
                  }
                });
  }

  private RedisGeoDirectoryRepair blockingThenSuccessfulRepair(
      CountDownLatch entered, CountDownLatch interrupted, AtomicInteger laterPasses)
      throws InterruptedException {
    var controlled = mock(RedisGeoDirectoryRepair.class);
    when(controlled.repair(anyInt(), anyInt(), any(), any()))
        .thenAnswer(
            invocation -> {
              entered.countDown();
              return awaitRepairCancellation(interrupted);
            })
        .thenAnswer(
            invocation -> {
              laterPasses.incrementAndGet();
              return RedisGeoDirectoryRepair.Outcome.COMPLETE;
            });
    return controlled;
  }

  private RedisGeoDirectoryRepair interruptibleRepair(CountDownLatch interrupted)
      throws InterruptedException {
    var repair = mock(RedisGeoDirectoryRepair.class);
    when(repair.repair(anyInt(), anyInt(), any(), any()))
        .thenAnswer(invocation -> awaitRepairCancellation(interrupted));
    return repair;
  }

  private static RedisGeoDirectoryRepair.Outcome awaitRepairCancellation(CountDownLatch interrupted)
      throws InterruptedException {
    try {
      new CountDownLatch(1).await();
      throw new AssertionError("Expected cancellation");
    } catch (InterruptedException exception) {
      interrupted.countDown();
      throw exception;
    }
  }

  private static void assertOneCancelledPass(MeterRegistry metrics) {
    assertThat(
            metrics
                .get("opencop_geo_directory_repair_duration_seconds")
                .tag("outcome", "CANCELLED")
                .timer()
                .count())
        .isEqualTo(1);
  }

  private void assertCancelledPassLoggedAtInfo() {
    // A cancelled pass is expected, so it is reported at INFO, never as a warning.
    assertThat(appender.list)
        .filteredOn(
            event ->
                event
                    .getFormattedMessage()
                    .startsWith("Geo directory repair incomplete: outcome=CANCELLED"))
        .singleElement()
        .extracting(ILoggingEvent::getLevel)
        .isEqualTo(Level.INFO);
    assertThat(appender.list).noneMatch(event -> event.getLevel() == Level.WARN);
  }

  private void assertRevokedLeadershipSkipsScheduledPass(RedisGeoDirectoryRepair controlled)
      throws InterruptedException {
    await()
        .atMost(Duration.ofSeconds(3))
        .untilAsserted(
            () ->
                assertThat(appender.list)
                    .extracting(ILoggingEvent::getFormattedMessage)
                    .anyMatch(m -> m.startsWith("Geo directory repair paused")));
    verify(controlled, times(1)).repair(anyInt(), anyInt(), any(), any());
  }

  private void assertRegrantedLeadershipCompletesScheduledPass(
      MeterRegistry metrics, AtomicInteger laterPasses) {
    await().atMost(Duration.ofSeconds(3)).until(() -> laterPasses.get() >= 1);
    assertThat(
            metrics
                .get("opencop_geo_directory_repair_duration_seconds")
                .tag("outcome", "COMPLETE")
                .timer()
                .count())
        .isPositive();
  }

  @Test
  void configuration_standalone_createsNoRepair() {
    context()
        .withPropertyValues("redis.mode=STANDALONE")
        .run(
            c -> {
              assertThat(c)
                  .hasNotFailed()
                  .hasSingleBean(LeadershipCoordinator.class)
                  .doesNotHaveBean(GeoDirectoryRepairJob.class)
                  .doesNotHaveBean(ThreadPoolTaskScheduler.class);
            });
  }

  @Test
  void configuration_disabledCron_validatesPropertiesButSchedulesNothing() {
    context()
        .withPropertyValues("redis.mode=CLUSTER", "opencop.geo.directory-repair.cron=-")
        .run(
            c -> {
              assertThat(c).hasNotFailed().hasSingleBean(GeoDirectoryRepairJob.class);
              assertThat(
                      c.getBean(ThreadPoolTaskScheduler.class)
                          .getScheduledThreadPoolExecutor()
                          .getQueue())
                  .isEmpty();
              assertThat(c.getBean(GeoDirectoryRepairProperties.class).zone())
                  .isEqualTo("America/New_York");
              assertThat(appender.list)
                  .extracting(ILoggingEvent::getFormattedMessage)
                  .containsExactly("Geo directory repair scheduling: status=DISABLED");
            });
  }

  @Test
  void configuration_staticLeadership_schedulesCron() {
    context()
        .withPropertyValues("redis.mode=CLUSTER")
        .run(
            c -> {
              assertThat(c).hasNotFailed();
              var leadership = c.getBean(LeadershipCoordinator.class);
              assertThat(leadership).isInstanceOf(StaticLeadership.class);
              assertThat(leadership.role().name()).isEqualTo("websocket");
              assertThat(leadership.isLeader()).isTrue();
              assertThat(
                      c.getBean(ThreadPoolTaskScheduler.class)
                          .getScheduledThreadPoolExecutor()
                          .getQueue())
                  .hasSize(1);
              assertThat(appender.list)
                  .extracting(ILoggingEvent::getFormattedMessage)
                  .containsExactly("Geo directory repair scheduling: status=SCHEDULED");
            });
  }

  @Test
  void configuration_notLeader_stillSchedulesCron() {
    context()
        .withBean(ScriptedLeadership.class, () -> new ScriptedLeadership("websocket"))
        .withPropertyValues("redis.mode=CLUSTER")
        .run(
            c -> {
              assertThat(c).hasNotFailed();
              assertThat(c.getBean(LeadershipCoordinator.class).isLeader()).isFalse();
              assertThat(
                      c.getBean(ThreadPoolTaskScheduler.class)
                          .getScheduledThreadPoolExecutor()
                          .getQueue())
                  .hasSize(1);
              assertThat(appender.list)
                  .extracting(ILoggingEvent::getFormattedMessage)
                  .containsExactly("Geo directory repair scheduling: status=SCHEDULED");
            });
  }

  @Test
  void configuration_invalidSettings_failStartup() {
    for (var property :
        List.of(
            "cron=invalid",
            "zone=invalid",
            "scan-count=0",
            "scan-pause=-1ms",
            "registration-batch-size=0")) {
      context()
          .withPropertyValues("redis.mode=CLUSTER", "opencop.geo.directory-repair." + property)
          .run(c -> assertThat(c).hasFailed());
    }
  }

  @Test
  void run_redisFailures_logsOnlyTypeAndAllowsLaterSuccess() throws Exception {
    var sensitive = "opencop:event:geo:{private-source}:event:private-object private-value";
    leadership.grantNextTerm();
    for (var failure :
        List.of(
            new QueryTimeoutException(sensitive),
            new DataAccessResourceFailureException(
                sensitive, new IllegalStateException("private-cause")))) {
      var repair = mock(RedisGeoDirectoryRepair.class);
      when(repair.repair(anyInt(), anyInt(), any(), any()))
          .thenThrow(failure)
          .thenReturn(RedisGeoDirectoryRepair.Outcome.COMPLETE);
      appender.list.clear();
      var metrics = new SimpleMeterRegistry();
      try {
        var job =
            new GeoDirectoryRepairJob(
                repair,
                new GeoDirectoryRepairProperties(
                    "-", "America/New_York", 1_000, Duration.ofMillis(10), 500),
                leadership,
                mock(TaskScheduler.class),
                metrics);
        job.run();
        var warnings =
            appender.list.stream().filter(event -> event.getLevel() == Level.WARN).toList();
        assertThat(warnings).hasSize(1);
        assertThat(warnings.getFirst().getFormattedMessage())
            .contains(
                "outcome=FAILED",
                "stage=INITIALIZING",
                "failureType=" + failure.getClass().getName(),
                "scans=0, restored=0, malformed=0");
        assertThat(
                metrics
                    .get("opencop_geo_directory_repair_duration_seconds")
                    .tag("outcome", "FAILED")
                    .timer()
                    .count())
            .isEqualTo(1);
        var lastSuccess =
            metrics.get("opencop_geo_directory_repair_last_success_timestamp_seconds").gauge();
        assertThat(lastSuccess.value()).isZero();

        job.run();

        assertThat(lastSuccess.value()).isPositive();
        assertThat(
                metrics
                    .get("opencop_geo_directory_repair_duration_seconds")
                    .tag("outcome", "COMPLETE")
                    .timer()
                    .count())
            .isEqualTo(1);
        assertThat(appender.list)
            .anySatisfy(
                event ->
                    assertThat(event.getFormattedMessage())
                        .startsWith("Geo directory repair complete:"));
        assertThat(appender.list)
            .allSatisfy(
                event -> {
                  assertThat(event.getFormattedMessage()).doesNotContain("private-", sensitive);
                  assertThat(event.getThrowableProxy()).isNull();
                });
      } finally {
        metrics.close();
      }
    }
  }

  @Test
  void run_whenNotLeader_skipsPassAndLogsOncePerTransition() throws Exception {
    var repair = mock(RedisGeoDirectoryRepair.class);
    when(repair.repair(anyInt(), anyInt(), any(), any()))
        .thenReturn(RedisGeoDirectoryRepair.Outcome.COMPLETE);
    var job =
        new GeoDirectoryRepairJob(
            repair,
            new GeoDirectoryRepairProperties(
                "-", "America/New_York", 1_000, Duration.ofMillis(10), 500),
            leadership,
            mock(TaskScheduler.class),
            registry);

    job.run();
    job.run();
    verify(repair, never()).repair(anyInt(), anyInt(), any(), any());
    assertThat(registry.find("opencop_geo_directory_repair_duration_seconds").timer()).isNull();

    leadership.grantNextTerm();
    job.run();
    verify(repair, times(1)).repair(anyInt(), anyInt(), any(), any());

    leadership.revokeCurrentTerm();
    job.run();
    verify(repair, times(1)).repair(anyInt(), anyInt(), any(), any());

    assertThat(appender.list)
        .extracting(ILoggingEvent::getFormattedMessage)
        .filteredOn(message -> message.contains("this WebSocket"))
        .containsExactly(
            "Geo directory repair paused: this WebSocket is not the leader"
                + " (leadership WAITING, term 0)",
            "Geo directory repair resumed: this WebSocket leads again"
                + " (leadership LEADING, term 1)",
            "Geo directory repair paused: this WebSocket is not the leader"
                + " (leadership LOST, term 1)");
  }

  @Test
  void listenerCallbacks_outsideAPass_startNothingAndInterruptNothing() throws Exception {
    var revokeDelivered = new CountDownLatch(1);
    var repair = mock(RedisGeoDirectoryRepair.class);
    when(repair.repair(anyInt(), anyInt(), any(), any()))
        .thenReturn(RedisGeoDirectoryRepair.Outcome.COMPLETE);
    var scheduler = mock(TaskScheduler.class);
    var job =
        new GeoDirectoryRepairJob(
            repair,
            new GeoDirectoryRepairProperties(
                "0 0 9 * * *", "America/New_York", 1_000, Duration.ofMillis(10), 500),
            leadership,
            scheduler,
            registry);
    leadership.addListener(job);
    leadership.addListener(countingRevokes(revokeDelivered));

    // A grant only admits later passes: it neither runs a pass nor touches the schedule.
    leadership.grantNextTerm();
    verifyNoInteractions(repair, scheduler);
    assertThat(appender.list).isEmpty();

    // A finished pass leaves no thread registered, so a later revoke interrupts nothing.
    job.run();
    verify(repair, times(1)).repair(anyInt(), anyInt(), any(), any());
    leadership.revokeCurrentTerm();
    assertThat(revokeDelivered.await(2, TimeUnit.SECONDS)).isTrue();
    assertThat(Thread.interrupted()).isFalse();
    assertThat(appender.list)
        .extracting(ILoggingEvent::getFormattedMessage)
        .noneMatch(message -> message.contains("cancelling the pass in progress"));
  }

  @Test
  void productionScheduler_blockedRepair_doesNotOverlapOrBlockHeartbeat_andShutdownInterrupts()
      throws Exception {
    var entered = new CountDownLatch(1);
    var interrupted = new CountDownLatch(1);
    var active = new AtomicInteger();
    var maximum = new AtomicInteger();
    var controlled = mock(RedisGeoDirectoryRepair.class);
    when(controlled.repair(anyInt(), anyInt(), any(), any()))
        .thenAnswer(
            invocation -> {
              maximum.accumulateAndGet(active.incrementAndGet(), Math::max);
              entered.countDown();
              try {
                new CountDownLatch(1).await();
                throw new AssertionError("Expected cancellation");
              } catch (InterruptedException exception) {
                interrupted.countDown();
                throw exception;
              } finally {
                active.decrementAndGet();
              }
            });
    var closingAt = new AtomicLong();
    context()
        .withUserConfiguration(WebSocketSchedulers.class)
        .withPropertyValues("redis.mode=CLUSTER", "opencop.geo.directory-repair.cron=*/1 * * * * *")
        .withInitializer(replacingRepairWith(controlled))
        .run(
            c -> {
              assertThat(c).hasNotFailed();
              assertThat(entered.await(3, TimeUnit.SECONDS)).isTrue();
              var heartbeat = c.getBean("wsHeartbeatScheduler", ThreadPoolTaskScheduler.class);
              var ticks = new AtomicInteger();
              var future =
                  heartbeat.scheduleAtFixedRate(ticks::incrementAndGet, Duration.ofMillis(10));
              await()
                  .atMost(Duration.ofSeconds(4))
                  .untilAsserted(() -> assertThat(ticks.get()).isGreaterThan(210));
              assertThat(maximum.get()).isEqualTo(1);
              verify(controlled, times(1)).repair(anyInt(), anyInt(), any(), any());
              assertThat(
                      c.getBean(MeterRegistry.class)
                          .get("opencop_geo_directory_repair_last_success_timestamp_seconds")
                          .gauge()
                          .value())
                  .isZero();
              future.cancel(true);
              closingAt.set(System.nanoTime());
            });
    assertThat(interrupted.await(2, TimeUnit.SECONDS)).isTrue();
    assertThat(System.nanoTime() - closingAt.get()).isLessThan(Duration.ofSeconds(2).toNanos());
  }

  @Test
  void productionScheduler_revokeDuringPass_cancelsPassAndKeepsCronForLaterLeadership()
      throws Exception {
    leadership.grantNextTerm();
    var entered = new CountDownLatch(1);
    var interrupted = new CountDownLatch(1);
    var laterPasses = new AtomicInteger();
    var controlled = blockingThenSuccessfulRepair(entered, interrupted, laterPasses);
    context()
        .withBean(ScriptedLeadership.class, () -> leadership)
        .withPropertyValues("redis.mode=CLUSTER", "opencop.geo.directory-repair.cron=*/1 * * * * *")
        .withInitializer(replacingRepairWith(controlled))
        .run(
            c -> {
              assertThat(c).hasNotFailed();
              assertThat(entered.await(3, TimeUnit.SECONDS)).isTrue();

              leadership.revokeCurrentTerm();

              // The job's listener cancels the pass in progress.
              assertThat(interrupted.await(2, TimeUnit.SECONDS)).isTrue();
              var metrics = c.getBean(MeterRegistry.class);
              await()
                  .atMost(Duration.ofSeconds(2))
                  .untilAsserted(() -> assertOneCancelledPass(metrics));
              // Not leading: later scheduled passes start and skip without the repair.
              assertRevokedLeadershipSkipsScheduledPass(controlled);

              // Leading again: the same cron schedule runs the next pass, no restart needed.
              leadership.grantNextTerm();
              assertRegrantedLeadershipCompletesScheduledPass(metrics, laterPasses);
            });
  }

  @Test
  void delayedOldRevoke_doesNotCancelNewTermRepairPass() throws Exception {
    var oldRevokeEntered = new CountDownLatch(1);
    var releaseOldRevoke = new CountDownLatch(1);
    var oldRevokeTerm = new AtomicInteger();
    leadership.addListener(
        delayedRevocationListener(oldRevokeEntered, releaseOldRevoke, oldRevokeTerm));

    var passEntered = new CountDownLatch(1);
    var releasePass = new CountDownLatch(1);
    var passInterrupted = new CountDownLatch(1);
    var passCompleted = new CountDownLatch(1);
    var repair = blockedRepairPass(passEntered, releasePass, passInterrupted);
    var job =
        new GeoDirectoryRepairJob(
            repair,
            new GeoDirectoryRepairProperties(
                "-", "America/New_York", 1_000, Duration.ofMillis(10), 500),
            leadership,
            mock(TaskScheduler.class),
            registry);
    leadership.addListener(job);
    var pass = repairPassThread(job, passCompleted);
    try {
      leadership.grantNextTerm();
      leadership.revokeCurrentTerm();
      assertThat(oldRevokeEntered.await(2, TimeUnit.SECONDS)).isTrue();

      var termTwoGrant = leadership.grantNextTermAsync();
      assertThat(leadership.state()).isEqualTo(LeadershipState.LEADING);
      assertThat(leadership.term()).isEqualTo(2);

      pass.start();
      assertThat(passEntered.await(2, TimeUnit.SECONDS)).isTrue();

      releaseOldRevoke.countDown();
      assertThat(ScriptedLeadership.awaitDelivery(termTwoGrant)).isEmpty();
      assertThat(oldRevokeTerm).hasValue(1);
      assertThat(passInterrupted.await(100, TimeUnit.MILLISECONDS)).isFalse();
      assertThat(pass.isAlive()).isTrue();

      releasePass.countDown();
      assertThat(passCompleted.await(2, TimeUnit.SECONDS)).isTrue();
      pass.join(2_000);
      assertThat(pass.isAlive()).isFalse();
      verify(repair, times(1)).repair(anyInt(), anyInt(), any(), any());
      assertCompletedDelayedRevokeOutcome(registry);
    } finally {
      releaseOldRevoke.countDown();
      releasePass.countDown();
      if (pass.isAlive()) {
        pass.interrupt();
      }
      pass.join(2_000);
      assertThat(pass.isAlive()).isFalse();
    }
  }

  private LeadershipListener delayedRevocationListener(
      CountDownLatch oldRevokeEntered,
      CountDownLatch releaseOldRevoke,
      AtomicInteger oldRevokeTerm) {
    return new LeadershipListener() {
      @Override
      public void onGranted(LeadershipGrant grant) {
        // This listener only delays revocation delivery.
      }

      @Override
      public void onRevoked(LeadershipRevocation revocation) {
        oldRevokeTerm.set(revocation.term());
        oldRevokeEntered.countDown();
        try {
          if (!releaseOldRevoke.await(5, TimeUnit.SECONDS)) {
            throw new AssertionError("The old revocation was never released");
          }
        } catch (InterruptedException exception) {
          Thread.currentThread().interrupt();
          throw new AssertionError("The old revocation listener was interrupted", exception);
        }
      }
    };
  }

  private RedisGeoDirectoryRepair blockedRepairPass(
      CountDownLatch passEntered, CountDownLatch releasePass, CountDownLatch passInterrupted)
      throws InterruptedException {
    var repair = mock(RedisGeoDirectoryRepair.class);
    when(repair.repair(anyInt(), anyInt(), any(), any()))
        .thenAnswer(
            invocation -> {
              passEntered.countDown();
              try {
                if (!releasePass.await(5, TimeUnit.SECONDS)) {
                  throw new AssertionError("The new-term repair pass was never released");
                }
                return RedisGeoDirectoryRepair.Outcome.COMPLETE;
              } catch (InterruptedException exception) {
                passInterrupted.countDown();
                throw exception;
              }
            });
    return repair;
  }

  private Thread repairPassThread(GeoDirectoryRepairJob job, CountDownLatch passCompleted) {
    return new Thread(
        () -> {
          try {
            job.run();
          } finally {
            passCompleted.countDown();
          }
        },
        "term-two-repair-pass");
  }

  private void assertCompletedDelayedRevokeOutcome(SimpleMeterRegistry registry) {
    assertThat(
            registry
                .get("opencop_geo_directory_repair_duration_seconds")
                .tag("outcome", "COMPLETE")
                .timer()
                .count())
        .isEqualTo(1);
    assertThat(
            registry
                .find("opencop_geo_directory_repair_duration_seconds")
                .tag("outcome", "CANCELLED")
                .timer())
        .isNull();
  }

  @Test
  void revokeDuringAdmissionCheck_isHeldUntilRegistrationThenCancelsPass() throws Exception {
    var gated = new GatedLeadership(leadership);
    var revokeDelivered = new CountDownLatch(1);
    var interrupted = new CountDownLatch(1);
    var repair = interruptibleRepair(interrupted);
    var job =
        new GeoDirectoryRepairJob(
            repair,
            new GeoDirectoryRepairProperties(
                "-", "America/New_York", 1_000, Duration.ofMillis(10), 500),
            gated,
            mock(TaskScheduler.class),
            registry);
    leadership.addListener(job);
    leadership.addListener(countingRevokes(revokeDelivered));
    leadership.grantNextTerm();
    var pass = new Thread(job::run, "repair-pass");
    try {
      pass.start();
      // The pass has seen LEADING and is inside its admission check, not yet registered.
      assertThat(gated.checking.await(2, TimeUnit.SECONDS)).isTrue();

      leadership.revokeCurrentTerm();

      // The job's revoke callback needs the lock the admission check holds, so it cannot finish
      // before the pass registers; otherwise it would find no pass and the pass would run on.
      assertThat(revokeDelivered.await(200, TimeUnit.MILLISECONDS)).isFalse();
      gated.release.countDown();
      assertThat(interrupted.await(2, TimeUnit.SECONDS)).isTrue();
      assertThat(revokeDelivered.await(2, TimeUnit.SECONDS)).isTrue();
      pass.join(2_000);
      assertThat(pass.isAlive()).isFalse();
      assertOneCancelledPass(registry);
      assertCancelledPassLoggedAtInfo();
    } finally {
      gated.release.countDown();
      pass.interrupt();
      pass.join(2_000);
    }
  }

  @Test
  void shippedConfiguration_setsWebSocketLeadershipRoleAndLeavesModeDefault() throws Exception {
    var sources =
        new YamlPropertySourceLoader()
            .load("websocketApplicationYaml", new ClassPathResource("application.yml"));
    assertThat(sources).hasSize(1);
    var yaml = sources.getFirst();
    // WebSocket's own file, not another module's application.yml on the test classpath.
    assertThat(yaml.getProperty("spring.application.name")).hasToString("opencop-websocket");
    assertThat(yaml.getProperty("opencop.leadership.role")).hasToString("websocket");
    assertThat(yaml.containsProperty("opencop.leadership.mode")).isFalse();
  }

  // Listeners run one at a time in registration order, so this one runs after the job's callback.
  private static LeadershipListener countingRevokes(CountDownLatch revoked) {
    return new LeadershipListener() {
      @Override
      public void onGranted(LeadershipGrant grant) {
        // Only revokes are counted.
      }

      @Override
      public void onRevoked(LeadershipRevocation revocation) {
        revoked.countDown();
      }
    };
  }

  /** Reads the scripted state, then holds the caller inside its leadership check until released. */
  private static final class GatedLeadership implements LeadershipCoordinator {
    private final ScriptedLeadership delegate;
    private final CountDownLatch checking = new CountDownLatch(1);
    private final CountDownLatch release = new CountDownLatch(1);

    private GatedLeadership(ScriptedLeadership delegate) {
      this.delegate = delegate;
    }

    @Override
    public boolean isLeading(int term) {
      boolean leading = delegate.isLeading(term);
      checking.countDown();
      try {
        if (!release.await(5, TimeUnit.SECONDS)) {
          throw new AssertionError("The leadership check was never released");
        }
      } catch (InterruptedException exception) {
        Thread.currentThread().interrupt();
      }
      return leading;
    }

    @Override
    public LeadershipRole role() {
      return delegate.role();
    }

    @Override
    public LeadershipState state() {
      return delegate.state();
    }

    @Override
    public int term() {
      return delegate.term();
    }

    @Override
    public void addListener(LeadershipListener listener) {
      delegate.addListener(listener);
    }
  }
}
