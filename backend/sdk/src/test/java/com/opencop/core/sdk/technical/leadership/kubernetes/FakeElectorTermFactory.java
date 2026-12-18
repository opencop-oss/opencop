// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.fail;

import com.opencop.core.sdk.technical.leadership.MutableClock;
import java.time.Duration;
import java.time.Instant;
import java.util.Deque;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Scripted {@link ElectorTermFactory}: preflight results come from a queue (empty means {@code
 * READY}), and every started term is a {@link FakeTerm} the test drives by hand.
 */
final class FakeElectorTermFactory implements ElectorTermFactory {

  private static final Duration TERM_WAIT = Duration.ofSeconds(5);

  private final MutableClock clock;
  private final AtomicInteger sequence;
  private final Deque<LeasePreflight.Result> preflights = new ConcurrentLinkedDeque<>();
  private final AtomicInteger preflightCalls = new AtomicInteger();
  private volatile RuntimeException preflightFailure;
  private final BlockingQueue<FakeTerm> started = new LinkedBlockingQueue<>();
  private volatile boolean closed;

  /**
   * @param sequence a counter shared with test listeners, so ordering across threads is visible
   */
  FakeElectorTermFactory(MutableClock clock, AtomicInteger sequence) {
    this.clock = clock;
    this.sequence = sequence;
  }

  void scriptPreflight(LeasePreflight.Outcome outcome) {
    scriptPreflight(LeasePreflight.Result.of(outcome));
  }

  void scriptPreflight(LeasePreflight.Result result) {
    preflights.addLast(result);
  }

  /** Every preflight throws {@code failure} until this is called again with {@code null}. */
  void failPreflightWith(RuntimeException failure) {
    preflightFailure = failure;
  }

  int preflightCalls() {
    return preflightCalls.get();
  }

  boolean closed() {
    return closed;
  }

  /** The next started term, within 5 s. */
  FakeTerm nextTerm() {
    var term = poll(TERM_WAIT);
    if (term == null) {
      fail("No elector term started within " + TERM_WAIT);
    }
    return term;
  }

  void assertNoTermFor(Duration wait) {
    assertThat(poll(wait)).as("unexpected elector term").isNull();
  }

  @Override
  public LeasePreflight.Result preflight() {
    preflightCalls.incrementAndGet();
    var failure = preflightFailure;
    if (failure != null) {
      throw failure;
    }
    var scripted = preflights.pollFirst();
    return scripted == null ? LeasePreflight.Result.of(LeasePreflight.Outcome.READY) : scripted;
  }

  @Override
  public String describeLease() {
    return "test/opencop-core-leader";
  }

  @Override
  public ElectorTerm startTerm(int attempt, TermCallbacks callbacks) {
    var term = new FakeTerm(callbacks, clock.instant());
    started.add(term);
    return term;
  }

  @Override
  public void close() {
    closed = true;
  }

  private FakeTerm poll(Duration wait) {
    try {
      return started.poll(wait.toMillis(), TimeUnit.MILLISECONDS);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new AssertionError("Interrupted while waiting for an elector term", e);
    }
  }

  /** One elector term driven by the test; mirrors fabric8's completion semantics. */
  final class FakeTerm implements ElectorTerm {

    private final TermCallbacks callbacks;
    private final CompletableFuture<Void> completion = new CompletableFuture<>();
    private volatile Instant lastActivity;
    private volatile Instant lastRenewalStart;
    private volatile boolean leading;
    private volatile boolean recordInvalid;
    private volatile boolean cancelled;
    private volatile int cancelSequence;
    private volatile CountDownLatch cancelGate;

    FakeTerm(TermCallbacks callbacks, Instant startedAt) {
      this.callbacks = callbacks;
      this.lastActivity = startedAt;
      this.lastRenewalStart = startedAt;
    }

    /** This process acquires the Lease: a successful read-then-write, like a renewal. */
    void grant() {
      renew();
      callbacks.onNewLeader("self");
      leading = true;
      callbacks.onStartLeading();
    }

    /** Renewal fails: stop callback if leading, then the term completes. */
    void lose() {
      stopLeadingIfLeading();
      completion.complete(null);
    }

    /** The term fails: stop callback if leading, then the term completes exceptionally. */
    void fail(Throwable cause) {
      stopLeadingIfLeading();
      completion.completeExceptionally(cause);
    }

    /** The elector read the Lease now, without a successful write. */
    void touch() {
      lastActivity = clock.instant();
    }

    /** The elector read the Lease now and the write that followed succeeded. */
    void renew() {
      var now = clock.instant();
      lastActivity = now;
      lastRenewalStart = now;
    }

    /**
     * A Lease read failed on a record the elector cannot use; like fabric8, the term then stops
     * without a callback and its future never completes.
     */
    void invalidateRecord() {
      lastActivity = clock.instant();
      recordInvalid = true;
    }

    /**
     * The term's future completes without the stop callback fabric8 normally makes first, as when a
     * non-API exception ends its loop while leading.
     */
    void endWithoutCallback() {
      leading = false;
      completion.complete(null);
    }

    /** cancel() blocks until {@code gate} opens, like a release call the API never answers. */
    void blockCancelUntil(CountDownLatch gate) {
      cancelGate = gate;
    }

    /** The elector stops reading the Lease; lastActivity stays frozen. */
    void hang() {
      // Nothing to do: lastActivity simply no longer moves.
    }

    boolean cancelled() {
      return cancelled;
    }

    int cancelSequence() {
      return cancelSequence;
    }

    @Override
    public CompletableFuture<?> completion() {
      return completion;
    }

    @Override
    public Instant lastActivity() {
      return lastActivity;
    }

    @Override
    public Instant lastRenewalStart() {
      return lastRenewalStart;
    }

    @Override
    public boolean recordInvalid() {
      return recordInvalid;
    }

    @Override
    public void cancel() {
      cancelled = true;
      cancelSequence = sequence.incrementAndGet();
      var gate = cancelGate;
      if (gate != null) {
        try {
          gate.await();
        } catch (InterruptedException _) {
          Thread.currentThread().interrupt();
        }
      }
      stopLeadingIfLeading();
      completion.cancel(true);
    }

    private void stopLeadingIfLeading() {
      if (leading) {
        leading = false;
        callbacks.onStopLeading();
      }
    }
  }
}
