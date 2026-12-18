// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.capability;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;

import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.Returned;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.Stopped;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.Threw;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.TimedOut;
import com.opencop.api.connect.technical.gateway.resource.Lease;
import java.io.IOException;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;

class CapabilityInvocationTest {

  private static final Duration AWAIT = Duration.ofSeconds(5);
  private static final Duration GRACE = Duration.ofMillis(500);
  private static final Duration SHORT_LIMIT = Duration.ofMillis(100);
  private static final Duration TIDYING_UP = Duration.ofMillis(100);

  private final CapabilityInvocation invocation = new CapabilityInvocation(GRACE);
  private final Lease lease = new Lease("The test's call");
  private final CountDownLatch running = new CountDownLatch(1);
  private final CountDownLatch release = new CountDownLatch(1);

  @AfterEach
  void releaseTheCall() {
    release.countDown();
  }

  /** What the capability logs names what its caller's log lines name. */
  @Test
  void aCallLogsUnderItsCallersLoggingContext() {
    var seen = new AtomicReference<String>();
    MDC.put("connection", "c1");
    try {
      invocation.invoke(() -> seen.set(MDC.get("connection")), AWAIT, lease);
    } finally {
      MDC.remove("connection");
    }

    assertThat(seen).hasValue("c1");
  }

  @Test
  void aCallThatReturnsReturnedAndItsLeaseEnds() {
    var outcome = invocation.invoke(() -> lease.check(), AWAIT, lease);

    assertThat(outcome).isInstanceOf(Returned.class);
    assertThatIllegalStateException().isThrownBy(lease::check);
  }

  @Test
  void aCallThatThrowsReportsWhatItThrewAndItsLeaseEnds() {
    var failure = new IOException("upstream refused");

    var outcome =
        invocation.invoke(
            () -> {
              throw failure;
            },
            AWAIT,
            lease);

    assertThat(outcome).isEqualTo(new Threw(failure));
    assertThatIllegalStateException().isThrownBy(lease::check);
  }

  /**
   * Interrupted at its time limit, the capability can no longer act through the host, and is waited
   * for while it tidies up.
   */
  @Test
  void aCallOutlivingItsLimitIsInterruptedRevokedAndGivenTheGraceToStop() {
    var actedWhileStopping = new AtomicReference<Throwable>();
    var tidied = new AtomicBoolean();

    var outcome = invocation.invoke(tidyingUp(actedWhileStopping, tidied), SHORT_LIMIT, lease);

    assertThat(outcome).isEqualTo(new TimedOut(SHORT_LIMIT, false));
    assertThat(tidied).isTrue();
    assertThat(actedWhileStopping.get()).isInstanceOf(IllegalStateException.class);
  }

  @Test
  void aCallIgnoringItsInterruptionIsAbandonedOnceTheGracePasses() {
    var started = System.nanoTime();

    var outcome = invocation.invoke(ignoringInterruption(), SHORT_LIMIT, lease);

    assertThat(outcome).isEqualTo(new TimedOut(SHORT_LIMIT, true));
    assertThat(Duration.ofNanos(System.nanoTime() - started)).isLessThan(AWAIT);
    assertThatIllegalStateException().isThrownBy(lease::check);
  }

  @Test
  void revokingTheLeaseStopsTheCallWithTheSameGrace() throws Exception {
    var actedWhileStopping = new AtomicReference<Throwable>();
    var tidied = new AtomicBoolean();
    var outcome =
        CompletableFuture.supplyAsync(
            () -> invocation.invoke(tidyingUp(actedWhileStopping, tidied), AWAIT, lease));
    assertThat(running.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    lease.revoke();

    assertThat(outcome.get(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isEqualTo(new Stopped(false));
    assertThat(tidied).isTrue();
    assertThat(actedWhileStopping.get()).isInstanceOf(IllegalStateException.class);
  }

  @Test
  void interruptingTheCallerStopsTheCallAndTheCallerStaysInterrupted() throws Exception {
    var outcome = new CompletableFuture<InvocationOutcome>();
    var stillInterrupted = new AtomicBoolean();
    var caller =
        Thread.ofVirtual()
            .start(
                () -> {
                  outcome.complete(invocation.invoke(ignoringInterruption(), AWAIT, lease));
                  stillInterrupted.set(Thread.currentThread().isInterrupted());
                });
    assertThat(running.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    caller.interrupt();

    assertThat(outcome.get(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isEqualTo(new Stopped(true));
    assertThat(caller.join(AWAIT)).isTrue();
    assertThat(stillInterrupted).isTrue();
    assertThatIllegalStateException().isThrownBy(lease::check);
  }

  @Test
  void aCallWhoseLeaseEndedBeforeItBeganNeverRuns() {
    lease.revoke();
    var ran = new AtomicBoolean();

    var outcome = invocation.invoke(() -> ran.set(true), AWAIT, lease);

    assertThat(outcome).isEqualTo(new Stopped(false));
    assertThat(ran).isFalse();
  }

  @Test
  void aCallWhoseCallerWasInterruptedBeforeItBeganNeverRuns() throws Exception {
    var ran = new AtomicBoolean();
    var outcome = new CompletableFuture<InvocationOutcome>();

    Thread.ofVirtual()
        .start(
            () -> {
              Thread.currentThread().interrupt();
              outcome.complete(invocation.invoke(() -> ran.set(true), AWAIT, lease));
            })
        .join(AWAIT);

    assertThat(outcome.get(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isEqualTo(new Stopped(false));
    assertThat(ran).isFalse();
    assertThatIllegalStateException().isThrownBy(lease::check);
  }

  /** An error is the capability's failure, reported with its own cause. */
  @Test
  void aCallThatThrowsAnErrorReportsThatError() {
    var error = new AssertionError("broken invariant");

    var outcome =
        invocation.invoke(
            () -> {
              throw error;
            },
            AWAIT,
            lease);

    assertThat(outcome).isEqualTo(new Threw(error));
  }

  /** Blocks until interrupted, then tidies up a moment, trying the host once more as it does. */
  private CapabilityInvocation.Body tidyingUp(
      AtomicReference<Throwable> actedWhileStopping, AtomicBoolean tidied) {
    return () -> {
      running.countDown();
      try {
        release.await();
      } catch (InterruptedException interrupted) {
        try {
          lease.check();
        } catch (IllegalStateException refused) {
          actedWhileStopping.set(refused);
        }
        Thread.sleep(TIDYING_UP);
        tidied.set(true);
        throw interrupted;
      }
    };
  }

  /** Goes on until the test releases it, whatever interrupts it. */
  private CapabilityInvocation.Body ignoringInterruption() {
    return () -> {
      running.countDown();
      while (release.getCount() > 0) {
        try {
          release.await();
        } catch (InterruptedException _) {
          // Ignored, as a capability that does not stop when asked.
        }
      }
    };
  }
}
