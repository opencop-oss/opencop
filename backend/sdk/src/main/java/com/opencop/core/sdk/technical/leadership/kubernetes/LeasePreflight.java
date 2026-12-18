// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import io.fabric8.kubernetes.api.model.coordination.v1.Lease;
import io.fabric8.kubernetes.api.model.coordination.v1.LeaseBuilder;
import io.fabric8.kubernetes.api.model.coordination.v1.LeaseSpec;
import io.fabric8.kubernetes.api.model.coordination.v1.LeaseSpecBuilder;
import io.fabric8.kubernetes.client.KubernetesClient;
import io.fabric8.kubernetes.client.KubernetesClientException;
import io.fabric8.kubernetes.client.dsl.base.PatchContext;
import io.fabric8.kubernetes.client.dsl.base.PatchType;
import jakarta.annotation.Nullable;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Reads the pre-created Lease before every elector term and makes its record usable by fabric8.
 *
 * <p>fabric8 cannot use a Lease whose record is incomplete: without a {@code spec} it tries to
 * create the Lease (our RBAC has no {@code create}), without {@code leaseDurationSeconds} it fails
 * with a null pointer, and without {@code acquireTime} or {@code renewTime} its term hangs. This
 * preflight fills only the missing fields with a JSON merge PATCH, and never creates a Lease.
 */
final class LeasePreflight {

  private static final Logger log = LoggerFactory.getLogger(LeasePreflight.class);
  private static final int MAX_DESCRIBED_CAUSES = 4;

  private final KubernetesClient client;
  private final String namespace;
  private final String leaseName;
  private final Duration leaseDuration;

  LeasePreflight(
      KubernetesClient client, String namespace, String leaseName, Duration leaseDuration) {
    this.client = client;
    this.namespace = namespace;
    this.leaseName = leaseName;
    this.leaseDuration = leaseDuration;
  }

  /**
   * One GET, plus one PATCH when the record is incomplete. API failures become outcomes; other
   * runtime exceptions propagate to the contention loop.
   */
  Result run() {
    try {
      var current = client.resources(Lease.class).inNamespace(namespace).withName(leaseName).get();
      if (current == null) {
        return Result.of(Outcome.LEASE_MISSING);
      }
      if (isComplete(current.getSpec())) {
        return Result.of(Outcome.READY);
      }
      initialize(current);
      log.info("Initialized bare Lease record {}/{} for leadership", namespace, leaseName);
      return Result.of(Outcome.INITIALIZED);
    } catch (KubernetesClientException e) {
      return failure(e);
    }
  }

  private void initialize(Lease current) {
    var existing = current.getSpec() == null ? new LeaseSpec() : current.getSpec();
    var epoch = ZonedDateTime.ofInstant(Instant.EPOCH, ZoneOffset.UTC);
    // Only the missing fields, so the merge patch leaves everything else (including any holder)
    // untouched.
    var spec = new LeaseSpecBuilder();
    if (existing.getAcquireTime() == null) {
      spec.withAcquireTime(epoch);
    }
    if (existing.getRenewTime() == null) {
      spec.withRenewTime(epoch);
    }
    if (existing.getLeaseDurationSeconds() == null) {
      spec.withLeaseDurationSeconds((int) leaseDuration.toSeconds());
    }
    if (existing.getLeaseTransitions() == null) {
      spec.withLeaseTransitions(0);
    }
    var patch =
        new LeaseBuilder()
            .withNewMetadata()
            .withNamespace(namespace)
            .withName(leaseName)
            .withResourceVersion(current.getMetadata().getResourceVersion())
            .endMetadata()
            .withSpec(spec.build())
            .build();
    // The same call fabric8's LeaseLock uses; the resourceVersion makes a concurrent change a 409.
    client.resource(patch).patch(PatchContext.of(PatchType.JSON_MERGE));
  }

  private static boolean isComplete(LeaseSpec spec) {
    return spec != null
        && spec.getLeaseDurationSeconds() != null
        && spec.getAcquireTime() != null
        && spec.getRenewTime() != null;
  }

  private static Result failure(KubernetesClientException e) {
    return new Result(classify(e), describe(e), e);
  }

  /** The failure outcome of a Lease API call; {@link LeaseCallFailures} shares it. */
  static Outcome classify(KubernetesClientException e) {
    return switch (e.getCode()) {
      case 401, 403 -> Outcome.FORBIDDEN;
      case 404 -> Outcome.LEASE_MISSING;
      case 409 -> Outcome.CONFLICT;
      default -> Outcome.API_ERROR;
    };
  }

  // fabric8 reports a call that got no HTTP response (refused connection, TLS or DNS failure,
  // timeout) as code -1 with a generic message, keeping the real error only in its causes, so the
  // detail names them: the outermost is often a wrapper, and the innermost alone can be vague.
  static String describe(KubernetesClientException e) {
    if (e.getCode() > 0) {
      return "HTTP " + e.getCode() + ": " + e.getMessage();
    }
    var detail = new StringBuilder("no HTTP response");
    var cause = e.getCause();
    for (int depth = 0; cause != null && depth < MAX_DESCRIBED_CAUSES; depth++) {
      detail.append(depth == 0 ? ": " : ", caused by ").append(cause.getClass().getSimpleName());
      if (cause.getMessage() != null) {
        detail.append(": ").append(cause.getMessage());
      }
      cause = cause.getCause();
    }
    return detail.toString();
  }

  /** What the preflight found; a failure's lower-case name is the meter's {@code reason} tag. */
  enum Outcome {
    /** The Lease exists with a complete record. */
    READY,
    /** The Lease had an incomplete record, which the preflight completed. */
    INITIALIZED,
    /** The Lease does not exist (HTTP 404); it is never created here. */
    LEASE_MISSING,
    /** The API refused the credentials or the verb (HTTP 401 or 403). */
    FORBIDDEN,
    /** A peer changed the Lease during initialization (HTTP 409); retried next cycle. */
    CONFLICT,
    /** Any other API failure, including an unreachable API server. */
    API_ERROR;

    /** Whether an elector term may start. */
    boolean ready() {
      return switch (this) {
        case READY, INITIALIZED -> true;
        case LEASE_MISSING, FORBIDDEN, CONFLICT, API_ERROR -> false;
      };
    }
  }

  /**
   * An outcome with a short detail for logs and the API failure behind it; the detail is empty and
   * the cause null unless the API failed.
   */
  record Result(Outcome outcome, String detail, @Nullable KubernetesClientException cause) {

    static Result of(Outcome outcome) {
      return new Result(outcome, "", null);
    }
  }
}
