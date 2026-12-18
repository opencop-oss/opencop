// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.filter.Filter;
import ch.qos.logback.core.read.ListAppender;
import ch.qos.logback.core.spi.FilterReply;
import com.opencop.core.sdk.technical.leadership.LeadershipMetrics;
import com.opencop.core.sdk.technical.leadership.LeadershipProperties;
import com.opencop.core.sdk.technical.leadership.LeadershipRole;
import com.opencop.core.sdk.technical.leadership.RecordingLeadershipListener;
import io.fabric8.kubernetes.api.model.coordination.v1.Lease;
import io.fabric8.kubernetes.api.model.coordination.v1.LeaseBuilder;
import io.fabric8.kubernetes.client.utils.KubernetesSerialization;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.slf4j.LoggerFactory;

/**
 * The fabric8 elector glue against {@link FakeKubernetesApiServer}: the real fabric8 elector and
 * JDK client over loopback HTTP, alone and under {@link LeaseLeadership}. Lease 3 s, renew 2 s,
 * retry 200 ms, back-off 10 ms, system clock.
 */
class Fabric8ElectorTermFactoryTest {

  private static final String NAMESPACE = "opencop-test";
  private static final String LEASE_NAME = "opencop-core-leader";
  private static final String LEASE_PATH =
      "/apis/coordination.k8s.io/v1/namespaces/opencop-test/leases/opencop-core-leader";
  private static final String IDENTITY = "core-pod-1-1a2b3c4d";
  private static final KubernetesSerialization SERIALIZATION = new KubernetesSerialization();
  private static final Duration WAIT = Duration.ofSeconds(5);
  // Longer than the gaps between renew attempts and below the client's 3 s request timeout, so
  // fabric8's renew loop keeps reading while it waits for failing writes, and its own stop callback
  // only comes after it has tried to release the Lease with another slow write.
  private static final Duration FAILED_WRITE_DELAY = Duration.ofMillis(1_500);

  @TempDir Path dir;

  private final SimpleMeterRegistry meters = new SimpleMeterRegistry();
  private FakeKubernetesApiServer server;
  private LeadershipProperties.Kubernetes settings;
  private Fabric8ElectorTermFactory factory;
  private final RecordingCallbacks callbacks = new RecordingCallbacks();

  @BeforeEach
  void startServer() {
    server = FakeKubernetesApiServer.start();
    settings =
        ServiceAccountFixture.create(dir, "elector-token", NAMESPACE)
            .settings(
                server.url(),
                Duration.ofSeconds(3),
                Duration.ofSeconds(2),
                Duration.ofMillis(200),
                Duration.ofMillis(10));
    var clock = Clock.systemUTC();
    // The production client: no fabric8 retries, 3 s timeouts, the rotating-token provider.
    var client = new KubernetesLeaseClientFactory(settings, clock).createClient();
    factory =
        new Fabric8ElectorTermFactory(
            client, NAMESPACE, settings, IDENTITY, new LeadershipRole("core"), meters, clock);
  }

  @AfterEach
  void stopServer() {
    factory.close();
    server.close();
  }

  @Test
  void startTerm_whenForeignHolderIsFresh_observesHolderWithoutLeading() throws Exception {
    // A fresh renewTime on every reply; one static body would expire after the 3 s lease and
    // fabric8 would try to take over.
    server.alwaysReply(
        "GET",
        LEASE_PATH,
        _ -> {
          var now = ZonedDateTime.now(ZoneOffset.UTC);
          return new FakeKubernetesApiServer.Response(
              200,
              lease()
                  .withNewSpec()
                  .withHolderIdentity("other-pod")
                  .withLeaseDurationSeconds(3)
                  .withAcquireTime(now)
                  .withRenewTime(now)
                  .withLeaseTransitions(4)
                  .endSpec()
                  .build());
        });

    var term = factory.startTerm(1, callbacks);
    var startedActivity = term.lastActivity();

    assertThat(callbacks.events.poll(WAIT.toMillis(), TimeUnit.MILLISECONDS))
        .isEqualTo("new-leader:other-pod");
    await().atMost(WAIT).until(() -> term.lastActivity().isAfter(startedActivity));
    assertThat(callbacks.events.poll(500, TimeUnit.MILLISECONDS)).isNull();
    assertThat(term.completion()).isNotDone();

    term.cancel();

    assertThat(term.completion()).isCancelled();
    assertThat(callbacks.events).doesNotContain("start");
    assertThat(server.requests())
        .isNotEmpty()
        .extracting(FakeKubernetesApiServer.RecordedRequest::method)
        .containsOnly("GET");
    assertThat(server.handlerErrors()).isEmpty();
  }

  @Test
  void startTerm_whenLeaseIsFree_leadsAndReleasesOnCancel() throws Exception {
    serveFreeLease();

    var term = factory.startTerm(1, callbacks);

    assertThat(callbacks.events.poll(WAIT.toMillis(), TimeUnit.MILLISECONDS))
        .isEqualTo("new-leader:" + IDENTITY);
    assertThat(callbacks.events.poll(WAIT.toMillis(), TimeUnit.MILLISECONDS)).isEqualTo("start");

    term.cancel();

    // fabric8 releases inside cancel(): it observes its own one-second record, then stops leading.
    assertThat(callbacks.drainUntil("stop")).endsWith("stop").doesNotContain("start");
    assertThat(term.completion()).isCancelled();
    assertThat(server.requests())
        .filteredOn(request -> request.method().equals("PATCH"))
        .last()
        .extracting(FakeKubernetesApiServer.RecordedRequest::body)
        .asString()
        .contains("\"leaseDurationSeconds\":1");
    assertThat(server.requests())
        .extracting(FakeKubernetesApiServer.RecordedRequest::method)
        .containsOnly("GET", "PATCH");
    assertThat(server.handlerErrors()).isEmpty();
  }

  @Test
  void startTerm_afterNewerTermStarted_supersededTermNeverWritesLease() throws Exception {
    var current = serveFreeLease();
    var superseded = factory.startTerm(1, callbacks);
    assertThat(callbacks.drainUntil("start")).endsWith("start");
    var newerCallbacks = new RecordingCallbacks();
    var newer = factory.startTerm(2, newerCallbacks);
    assertThat(newerCallbacks.drainUntil("start")).endsWith("start");

    superseded.cancel();

    // The superseded term (same identity) stopped without releasing the Lease the newer term holds.
    assertThat(callbacks.drainUntil("stop")).endsWith("stop");
    assertThat(patchBodies()).noneMatch(body -> body.contains("\"leaseDurationSeconds\":1"));
    assertThat(current.get().getSpec().getHolderIdentity()).isEqualTo(IDENTITY);
    assertThat(current.get().getSpec().getLeaseDurationSeconds()).isEqualTo(3);
    assertThat(newerCallbacks.events.poll(500, TimeUnit.MILLISECONDS)).isNull();

    newer.cancel();

    assertThat(newerCallbacks.drainUntil("stop")).endsWith("stop");
    assertThat(patchBodies().getLast()).contains("\"leaseDurationSeconds\":1");
    assertThat(server.handlerErrors()).isEmpty();
  }

  @Test
  void startTerm_whenLeaseRecordLosesARequiredFieldWhileLeading_flagsTheRecordInvalid()
      throws Exception {
    var current = serveFreeLease();
    var term = factory.startTerm(1, callbacks);
    assertThat(callbacks.drainUntil("start")).endsWith("start");
    assertThat(term.recordInvalid()).isFalse();

    // Re-applied bare: fabric8 cannot convert a record without leaseDurationSeconds.
    current.set(lease().withNewSpec().withHolderIdentity(IDENTITY).endSpec().build());

    await().atMost(WAIT).until(term::recordInvalid);
    assertThat(term.completion()).isNotDone();

    term.cancel();

    assertThat(term.completion()).isCancelled();
    assertThat(server.handlerErrors()).isEmpty();
  }

  @Test
  void startTerm_whenReadsStartFailingWhileFollowing_countsThemAndKeepsRetrying() {
    var status = new AtomicInteger(200);
    server.alwaysReply(
        "GET",
        LEASE_PATH,
        _ ->
            status.get() == 200
                ? new FakeKubernetesApiServer.Response(200, freshForeignLease())
                : new FakeKubernetesApiServer.Response(
                    status.get(),
                    FakeKubernetesApiServer.failureStatus(
                        status.get(), "Scripted", "scripted failure")));
    var warnings = captureWarnings();
    try {
      var term = factory.startTerm(1, callbacks);
      await().atMost(WAIT).until(() -> callbacks.events.contains("new-leader:other-pod"));

      // get denied after the term began: no preflight runs, so only this count shows it.
      status.set(403);
      await().atMost(WAIT).until(() -> leaseCallFailures("get", "forbidden") >= 3);
      status.set(500);
      await().atMost(WAIT).until(() -> leaseCallFailures("get", "api_error") >= 2);

      assertThat(warnings.list).as("one per call and reason a minute").hasSize(2);
      assertThat(term.completion()).as("fabric8 keeps retrying").isNotDone();

      status.set(200);
      var readsAtRecovery = requestCount("GET");
      await().atMost(WAIT).until(() -> requestCount("GET") >= readsAtRecovery + 2);
      var failuresAfterRecovery = totalLeaseCallFailures();
      var readsLater = requestCount("GET");
      await().atMost(WAIT).until(() -> requestCount("GET") >= readsLater + 3);
      assertThat(totalLeaseCallFailures())
          .as("successful reads count nothing")
          .isEqualTo(failuresAfterRecovery);

      term.cancel();
      assertThat(term.completion()).isCancelled();
    } finally {
      releaseWarnings(warnings);
    }
  }

  @Test
  void startTerm_whenWritesAreDenied_countsPatchFailuresAndNeverLeads() {
    serveFreeLeaseWithWriteStatus(403);
    var warnings = captureWarnings();
    try {
      var term = factory.startTerm(1, callbacks);

      await().atMost(WAIT).until(() -> leaseCallFailures("patch", "forbidden") >= 2);
      assertThat(callbacks.events).doesNotContain("start");
      assertThat(warnings.list).hasSize(1);

      term.cancel();
      assertThat(term.completion()).isCancelled();
    } finally {
      releaseWarnings(warnings);
    }
  }

  @Test
  void startTerm_whenTheLeaseIsDeletedMidTerm_flagsTheRecordInvalidAndNeverCreatesIt() {
    var deleted = new AtomicBoolean();
    server.alwaysReply(
        "GET",
        LEASE_PATH,
        _ ->
            deleted.get()
                ? new FakeKubernetesApiServer.Response(
                    404, FakeKubernetesApiServer.failureStatus(404, "NotFound", "lease not found"))
                : new FakeKubernetesApiServer.Response(200, freshForeignLease()));
    var term = factory.startTerm(1, callbacks);
    await().atMost(WAIT).until(() -> callbacks.events.contains("new-leader:other-pod"));

    deleted.set(true);

    await().atMost(WAIT).until(term::recordInvalid);
    assertThat(requestCount("POST")).as("the Lease is never created").isZero();
    assertThat(meters.find(LeaseMetrics.LEASE_CALL_FAILURES).counter())
        .as("a missing record is reported by the preflight, not as a call failure")
        .isNull();
    term.cancel();
    assertThat(server.handlerErrors()).isEmpty();
  }

  @Test
  void startTerm_whenAWriteConflicts_doesNotCountIt() {
    serveFreeLeaseWithWriteStatus(409);

    var term = factory.startTerm(1, callbacks);

    await().atMost(WAIT).until(() -> requestCount("PATCH") >= 2);
    assertThat(meters.find(LeaseMetrics.LEASE_CALL_FAILURES).counter()).isNull();
    term.cancel();
  }

  @Test
  void leaseLeadership_whenReadsSucceedButWritesFail_revokesBeforeTheLeaseExpires()
      throws Exception {
    var failWrites = new AtomicBoolean();
    var current = serveFreeLease(failWrites);
    var registry = new SimpleMeterRegistry();
    var coordinator =
        new LeaseLeadership(
            new LeadershipRole("core"), settings, factory, IDENTITY, registry, Clock.systemUTC());
    var listener = new RecordingLeadershipListener();
    coordinator.addListener(listener);
    try {
      coordinator.start();
      assertThat(listener.nextGrant().term()).isEqualTo(1);

      failWrites.set(true);
      var readsBefore = requestCount("GET");

      listener.nextRevocation();
      var revocationSeen = Instant.now(); // after the revoke was applied, so a conservative bound

      // The Lease still holds the last successful renewal; the revoke came before it expired.
      var renewTime = current.get().getSpec().getRenewTime().toInstant();
      assertThat(revocationSeen).isBefore(renewTime.plus(settings.leaseDuration()));
      assertThat(requestCount("GET")).as("Lease reads kept succeeding").isGreaterThan(readsBefore);
      assertThat(
              registry
                  .get(LeadershipMetrics.TRANSITIONS)
                  .tags("to", "lost", "reason", "renewal_stalled")
                  .counter()
                  .count())
          .as("revoked by the renew-deadline rule, not by fabric8's delayed stop callback")
          .isEqualTo(1.0);
    } finally {
      coordinator.stop();
      coordinator.destroy();
      registry.close();
    }
  }

  private AtomicReference<Lease> serveFreeLease() {
    return serveFreeLease(new AtomicBoolean());
  }

  /**
   * A stateful free Lease: a static "unheld" reply would make fabric8 see itself lose and regain
   * the Lease on every renewal. While {@code failWrites} is set, every PATCH fails with HTTP 500
   * after {@link #FAILED_WRITE_DELAY}, as writes to an overloaded API server do, and reads still
   * succeed.
   */
  private AtomicReference<Lease> serveFreeLease(AtomicBoolean failWrites) {
    var past = ZonedDateTime.now(ZoneOffset.UTC).minusMinutes(5);
    var current =
        new AtomicReference<Lease>(
            lease()
                .withNewSpec()
                .withLeaseDurationSeconds(3)
                .withAcquireTime(past)
                .withRenewTime(past)
                .withLeaseTransitions(0)
                .endSpec()
                .build());
    server.alwaysReply(
        "GET", LEASE_PATH, _ -> new FakeKubernetesApiServer.Response(200, current.get()));
    server.alwaysReply(
        "PATCH",
        LEASE_PATH,
        request -> {
          if (failWrites.get()) {
            sleep(FAILED_WRITE_DELAY);
            return new FakeKubernetesApiServer.Response(
                500,
                FakeKubernetesApiServer.failureStatus(500, "InternalError", "scripted outage"));
          }
          var patched = SERIALIZATION.unmarshal(request.body(), Lease.class);
          var updated =
              current.updateAndGet(
                  lease -> new LeaseBuilder(lease).withSpec(patched.getSpec()).build());
          return new FakeKubernetesApiServer.Response(200, updated);
        });
    return current;
  }

  /** A free Lease to read, with every write answered by {@code status}. */
  private void serveFreeLeaseWithWriteStatus(int status) {
    var past = ZonedDateTime.now(ZoneOffset.UTC).minusMinutes(5);
    var free =
        lease()
            .withNewSpec()
            .withLeaseDurationSeconds(3)
            .withAcquireTime(past)
            .withRenewTime(past)
            .withLeaseTransitions(0)
            .endSpec()
            .build();
    server.alwaysReply("GET", LEASE_PATH, _ -> new FakeKubernetesApiServer.Response(200, free));
    server.alwaysReply(
        "PATCH",
        LEASE_PATH,
        _ ->
            new FakeKubernetesApiServer.Response(
                status, FakeKubernetesApiServer.failureStatus(status, "Scripted", "scripted")));
  }

  /** Held by another pod with a fresh renewal, so fabric8 follows without trying to take over. */
  private static Lease freshForeignLease() {
    var now = ZonedDateTime.now(ZoneOffset.UTC);
    return lease()
        .withNewSpec()
        .withHolderIdentity("other-pod")
        .withLeaseDurationSeconds(3)
        .withAcquireTime(now)
        .withRenewTime(now)
        .withLeaseTransitions(4)
        .endSpec()
        .build();
  }

  private double leaseCallFailures(String call, String reason) {
    var counter =
        meters
            .find(LeaseMetrics.LEASE_CALL_FAILURES)
            .tags("call", call, "reason", reason)
            .counter();
    return counter == null ? 0 : counter.count();
  }

  private double totalLeaseCallFailures() {
    return meters.find(LeaseMetrics.LEASE_CALL_FAILURES).counters().stream()
        .mapToDouble(Counter::count)
        .sum();
  }

  private static ListAppender<ILoggingEvent> captureWarnings() {
    var appender = new ListAppender<ILoggingEvent>();
    appender.list = new CopyOnWriteArrayList<>();
    appender.addFilter(
        new Filter<>() {
          @Override
          public FilterReply decide(ILoggingEvent event) {
            return event.getLevel() == Level.WARN ? FilterReply.NEUTRAL : FilterReply.DENY;
          }
        });
    appender.start();
    ((Logger) LoggerFactory.getLogger(LeaseCallFailures.class)).addAppender(appender);
    return appender;
  }

  private static void releaseWarnings(ListAppender<ILoggingEvent> appender) {
    ((Logger) LoggerFactory.getLogger(LeaseCallFailures.class)).detachAppender(appender);
    appender.stop();
  }

  private long requestCount(String method) {
    return server.requests().stream().filter(request -> request.method().equals(method)).count();
  }

  private static void sleep(Duration duration) {
    try {
      Thread.sleep(duration);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException("Interrupted while delaying a scripted reply", e);
    }
  }

  private List<String> patchBodies() {
    return server.requests().stream()
        .filter(request -> request.method().equals("PATCH"))
        .map(FakeKubernetesApiServer.RecordedRequest::body)
        .toList();
  }

  private static LeaseBuilder lease() {
    return new LeaseBuilder()
        .withNewMetadata()
        .withName(LEASE_NAME)
        .withNamespace(NAMESPACE)
        .withResourceVersion("1")
        .endMetadata();
  }

  /** Records fabric8's callbacks as strings in arrival order. */
  private static final class RecordingCallbacks implements ElectorTermFactory.TermCallbacks {

    private final BlockingQueue<String> events = new LinkedBlockingQueue<>();

    @Override
    public void onStartLeading() {
      events.add("start");
    }

    @Override
    public void onStopLeading() {
      events.add("stop");
    }

    @Override
    public void onNewLeader(String holder) {
      events.add("new-leader:" + holder);
    }

    /** Events up to and including {@code last}, each within 5 s. */
    List<String> drainUntil(String last) throws InterruptedException {
      var drained = new ArrayList<String>();
      while (drained.isEmpty() || !drained.getLast().equals(last)) {
        var event = events.poll(WAIT.toMillis(), TimeUnit.MILLISECONDS);
        assertThat(event).as("callback after %s", drained).isNotNull();
        drained.add(event);
      }
      return drained;
    }
  }
}
