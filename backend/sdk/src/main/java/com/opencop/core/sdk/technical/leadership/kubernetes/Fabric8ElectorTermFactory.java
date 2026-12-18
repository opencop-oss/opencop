// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import com.opencop.core.sdk.technical.leadership.LeadershipProperties;
import com.opencop.core.sdk.technical.leadership.LeadershipRole;
import io.fabric8.kubernetes.client.KubernetesClient;
import io.fabric8.kubernetes.client.KubernetesClientException;
import io.fabric8.kubernetes.client.extended.leaderelection.LeaderCallbacks;
import io.fabric8.kubernetes.client.extended.leaderelection.LeaderElectionConfigBuilder;
import io.fabric8.kubernetes.client.extended.leaderelection.resourcelock.LeaderElectionRecord;
import io.fabric8.kubernetes.client.extended.leaderelection.resourcelock.LeaseLock;
import io.fabric8.kubernetes.client.extended.leaderelection.resourcelock.Lock;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Clock;
import java.time.Instant;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicReference;

/** fabric8 implementation: one single-use {@code LeaderElector} per term over the Lease. */
final class Fabric8ElectorTermFactory implements ElectorTermFactory {

  private final KubernetesClient client;
  private final String namespace;
  private final LeadershipProperties.Kubernetes settings;
  private final String identity;
  private final Clock clock;
  private final LeaseCallFailures callFailures;
  private final LeasePreflight preflight;
  private final AtomicReference<ActivityRecordingLock> latestLock = new AtomicReference<>();

  Fabric8ElectorTermFactory(
      KubernetesClient client,
      String namespace,
      LeadershipProperties.Kubernetes settings,
      String identity,
      LeadershipRole role,
      MeterRegistry meterRegistry,
      Clock clock) {
    this.client = client;
    this.namespace = namespace;
    this.settings = settings;
    this.identity = identity;
    this.clock = clock;
    this.callFailures =
        new LeaseCallFailures(
            new LeaseMetrics(meterRegistry, role), role.name(), describeLease(), clock);
    this.preflight =
        new LeasePreflight(client, namespace, settings.leaseName(), settings.leaseDuration());
  }

  @Override
  public LeasePreflight.Result preflight() {
    return preflight.run();
  }

  @Override
  public String describeLease() {
    return namespace + "/" + settings.leaseName();
  }

  @Override
  public ElectorTerm startTerm(int attempt, TermCallbacks callbacks) {
    var lock =
        new ActivityRecordingLock(
            new LeaseLock(namespace, settings.leaseName(), identity), callFailures, clock);
    // Every term uses the same identity, so a superseded term that is still wedged in a call could
    // otherwise release or renew the Lease the new term holds. Fence its writes first.
    var superseded = latestLock.getAndSet(lock);
    if (superseded != null) {
      superseded.retire();
    }
    var config =
        new LeaderElectionConfigBuilder()
            .withName(settings.leaseName() + "-attempt-" + attempt)
            .withLock(lock)
            .withLeaseDuration(settings.leaseDuration())
            .withRenewDeadline(settings.renewDeadline())
            .withRetryPeriod(settings.retryPeriod())
            .withReleaseOnCancel(true)
            .withLeaderCallbacks(
                new LeaderCallbacks(
                    callbacks::onStartLeading, callbacks::onStopLeading, callbacks::onNewLeader))
            .build();
    // start() only schedules the elector's loops on fabric8's executor; it does not block.
    var completion = client.leaderElector().withConfig(config).build().start();
    return new Fabric8Term(completion, lock);
  }

  @Override
  public void close() {
    client.close();
  }

  private record Fabric8Term(CompletableFuture<?> completion, ActivityRecordingLock lock)
      implements ElectorTerm {

    @Override
    public Instant lastActivity() {
      return lock.lastRead();
    }

    @Override
    public Instant lastRenewalStart() {
      return lock.lastRenewalStart();
    }

    @Override
    public boolean recordInvalid() {
      return lock.recordInvalid();
    }

    @Override
    public void cancel() {
      completion.cancel(true);
    }
  }

  /**
   * Timestamps every Lease read, and promotes a read's start to the last renewal once the write
   * that follows it succeeds. fabric8 reads the Lease on every acquire and renew attempt, so the
   * last read is the liveness signal of a following term; the last renewal is that of a leading
   * term, whose reads can keep succeeding while its writes fail.
   */
  private static final class ActivityRecordingLock implements Lock {

    private final Lock delegate;
    private final LeaseCallFailures callFailures;
    private final Clock clock;
    private volatile Instant lastRead;
    private volatile Instant lastRenewalStart;
    private volatile boolean retired;
    private volatile boolean recordInvalid;

    ActivityRecordingLock(Lock delegate, LeaseCallFailures callFailures, Clock clock) {
      this.delegate = delegate;
      this.callFailures = callFailures;
      this.clock = clock;
      this.lastRead = clock.instant();
      this.lastRenewalStart = lastRead;
    }

    Instant lastRead() {
      return lastRead;
    }

    Instant lastRenewalStart() {
      return lastRenewalStart;
    }

    boolean recordInvalid() {
      return recordInvalid;
    }

    /** A newer term started; this term may still read the Lease but never writes it again. */
    void retire() {
      retired = true;
    }

    // A record that loses a required field mid-term (for example a Lease re-applied bare) makes
    // fabric8's record conversion throw a null pointer. fabric8 retries only API errors, so the
    // term's loop stops for good without a callback; the flag lets the contention loop abandon the
    // term, and the next preflight completes the record. The exception propagates unchanged.
    @Override
    public LeaderElectionRecord get(KubernetesClient client) {
      lastRead = clock.instant();
      try {
        var electionRecord = delegate.get(client);
        if (electionRecord == null) {
          // The Lease is gone (fabric8 maps a 404 to a null record). Left alone, fabric8 would call
          // create() on every attempt and log its rejection forever; ending the term instead lets
          // the preflight report the missing Lease through the documented signals.
          recordInvalid = true;
        }
        return electionRecord;
      } catch (KubernetesClientException e) {
        // An API error: counted, then fabric8 retries it on its own period. Still a read attempt
        // for the watchdog, so a follower facing a lasting failure keeps its term; the count and
        // its log are how that failure surfaces.
        callFailures.report(LeaseCallFailures.Call.GET, e);
        throw e;
      } catch (RuntimeException e) {
        recordInvalid = true;
        throw e;
      }
    }

    // fabric8 creates the Lease when it reads none. Leadership never creates it: the Lease is
    // pre-created per role, the RBAC has no create verb, and a missing Lease is reported by the
    // preflight. fabric8 catches this exception, logs it and retries on its own period.
    @Override
    public void create(KubernetesClient client, LeaderElectionRecord leaderElectionRecord) {
      throw new KubernetesClientException(
          "Leadership never creates the Lease " + delegate.describe() + "; it must be pre-created");
    }

    // fabric8 catches this exception like any failed write: a superseded term cannot renew and
    // its release-on-cancel is skipped, so it can never shorten the Lease a newer term holds.
    @Override
    public void update(KubernetesClient client, LeaderElectionRecord leaderElectionRecord) {
      if (retired) {
        throw new KubernetesClientException(
            "Superseded leadership term no longer writes the Lease " + delegate.describe());
      }
      // fabric8 reads and then writes under its elector's monitor, so the last read is the one
      // this write is based on; its renewTime was taken just before that read started.
      var readStart = lastRead;
      try {
        delegate.update(client, leaderElectionRecord);
      } catch (KubernetesClientException e) {
        callFailures.report(LeaseCallFailures.Call.PATCH, e);
        throw e;
      }
      lastRenewalStart = readStart;
    }

    @Override
    public String identity() {
      return delegate.identity();
    }

    @Override
    public String describe() {
      return delegate.describe();
    }
  }
}
