// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.capability;

import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.Stopped;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.Threw;
import com.opencop.api.connect.technical.gateway.capability.InvocationOutcome.TimedOut;
import com.opencop.api.connect.technical.gateway.resource.Lease;
import java.time.Duration;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.slf4j.MDC;

/**
 * Invokes a capability's code, an on-connect action's or a connection task handler's, on a thread
 * of its own, within a time limit and under the lease of the context lent for the invocation.
 *
 * <p>The call ends when the code returns or throws, when its time limit passes, or when it is
 * stopped: its lease revoked, or its caller interrupted. Timed out or stopped, the code is
 * interrupted and its lease revoked at once, so it can no longer act through the host, then given
 * one grace to stop. A capability that ignores its interruption longer is abandoned: it may still
 * run, but powerless through the host. A call stopped before it began never runs. Whatever ended
 * the call, its lease ends with it. The code logs under its caller's logging context, so what it
 * logs names the connection and task its caller does.
 */
public final class CapabilityInvocation {

  /** How long a timed-out or stopped call is waited for, for actions and tasks alike. */
  public static final Duration GRACE = Duration.ofSeconds(5);

  private static final ThreadFactory CALL_THREADS =
      Thread.ofVirtual().name("connection-capability-", 0).factory();

  private final Duration stopGrace;

  /**
   * @param grace how long a timed-out or stopped call is waited for
   */
  public CapabilityInvocation(Duration grace) {
    this.stopGrace = Objects.requireNonNull(grace, "grace");
    if (grace.isNegative()) {
      throw new IllegalArgumentException("grace must not be negative");
    }
  }

  /** The capability's code, run with the context lent under the call's lease. */
  @FunctionalInterface
  public interface Body {
    @SuppressWarnings("java:S112") // Capabilities reach upstream systems with their own clients.
    void call() throws Exception;
  }

  /**
   * Calls the code and waits for the call to end.
   *
   * @param limit how long the code may run before it is interrupted
   * @param lease the lease of the context lent for the call; revoking it stops the call
   */
  public InvocationOutcome invoke(Body body, Duration limit, Lease lease) {
    // Stopped before it began: it never runs.
    if (lease.isRevoked() || Thread.currentThread().isInterrupted()) {
      lease.revoke();
      return new Stopped(false);
    }
    var ended = new CompletableFuture<Void>();
    var logContext = MDC.getCopyOfContextMap();
    var thread = CALL_THREADS.newThread(() -> run(body, ended, logContext));
    thread.start();
    try {
      CompletableFuture.anyOf(ended, lease.revocation()).get(limit.toNanos(), TimeUnit.NANOSECONDS);
    } catch (TimeoutException _) {
      return new TimedOut(limit, !stopsWithinGrace(thread, lease, ended));
    } catch (InterruptedException _) {
      var ignored = !stopsWithinGrace(thread, lease, ended);
      Thread.currentThread().interrupt();
      return new Stopped(ignored);
    } catch (ExecutionException _) {
      // The code threw; told apart from a stop below.
    }
    if (!ended.isDone()) {
      return new Stopped(!stopsWithinGrace(thread, lease, ended));
    }
    lease.revoke();
    return ended.state() == Future.State.SUCCESS
        ? InvocationOutcome.RETURNED
        : new Threw(ended.exceptionNow());
  }

  /** Whatever the code throws, an {@link Error} too, is its outcome, as an executor's future's. */
  @SuppressWarnings("java:S1181")
  private static void run(
      Body body, CompletableFuture<Void> ended, Map<String, String> logContext) {
    if (logContext != null) {
      MDC.setContextMap(logContext);
    }
    try {
      body.call();
      ended.complete(null);
    } catch (Throwable failure) {
      ended.completeExceptionally(failure);
    } finally {
      MDC.clear();
    }
  }

  /**
   * Interrupts the code, its lease revoked first, and waits the grace for it to end, through any
   * interruption of the caller, which is kept.
   *
   * @return whether it ended within the grace
   */
  private boolean stopsWithinGrace(Thread thread, Lease lease, CompletableFuture<Void> ended) {
    lease.revoke();
    thread.interrupt();
    var interrupted = Thread.interrupted();
    var deadline = System.nanoTime() + stopGrace.toNanos();
    try {
      while (true) {
        try {
          ended.get(Math.max(0, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
          return true;
        } catch (ExecutionException _) {
          return true;
        } catch (TimeoutException _) {
          return false;
        } catch (InterruptedException _) {
          interrupted = true;
        }
      }
    } finally {
      if (interrupted) {
        Thread.currentThread().interrupt();
      }
    }
  }
}
