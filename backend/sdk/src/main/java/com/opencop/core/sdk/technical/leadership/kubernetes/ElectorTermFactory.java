// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import java.time.Instant;
import java.util.concurrent.CompletableFuture;

/**
 * The single fabric8 boundary of Lease leadership: Lease I/O and single-use elector construction.
 * {@link LeaseLeadership} stays a pure state machine over it.
 */
interface ElectorTermFactory {

  /** Reads (and if needed completes) the Lease record before a term. */
  LeasePreflight.Result preflight();

  /** {@code <namespace>/<leaseName>}, for logs. */
  String describeLease();

  /** Starts one single-use elector term; must not block. */
  ElectorTerm startTerm(int attempt, TermCallbacks callbacks);

  /** Closes the Kubernetes client; idempotent. */
  void close();

  /** One run of one elector. */
  interface ElectorTerm {

    /** fabric8 semantics: completes only when leading ends; a follower's never completes. */
    CompletableFuture<?> completion();

    /** When the elector last started a Lease read; the non-leading watchdog's liveness signal. */
    Instant lastActivity();

    /**
     * When the Lease read that preceded this term's last successful Lease write started, that is
     * the start of its last acquisition or renewal; the term's start until a write succeeds. The
     * leading term's stall rule measures the renew deadline from here.
     */
    Instant lastRenewalStart();

    /**
     * Whether a Lease read failed with something other than an API error, typically a record
     * fabric8 cannot convert because a field it requires is missing. fabric8 retries only API
     * errors, so such a term has stopped for good.
     */
    boolean recordInvalid();

    /** Cancels the term with release-on-cancel; may block for one API call. */
    void cancel();
  }

  /** fabric8's leader callbacks for one term. */
  interface TermCallbacks {

    void onStartLeading();

    void onStopLeading();

    void onNewLeader(String holder);
  }
}
