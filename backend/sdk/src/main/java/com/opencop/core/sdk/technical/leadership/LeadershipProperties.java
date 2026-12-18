// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import java.net.InetAddress;
import java.net.URI;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Objects;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Leadership configuration under {@code opencop.leadership}.
 *
 * <ul>
 *   <li>{@code role} (required to activate leadership): the service name, for example {@code core};
 *       the Lease name defaults to {@code opencop-<role>-leader}.
 *   <li>{@code mode} (default {@code static} for an opted-in role): {@code static} or {@code
 *       kubernetes}.
 *   <li>{@code kubernetes.lease-name} (default {@code opencop-<role>-leader}).
 *   <li>{@code kubernetes.namespace} (default: the mounted service-account namespace).
 *   <li>{@code kubernetes.service-account-dir} (default {@code
 *       /var/run/secrets/kubernetes.io/serviceaccount}).
 *   <li>{@code kubernetes.api-server-url} (default {@code https://kubernetes.default.svc}; plain
 *       {@code http} only to a loopback address).
 *   <li>{@code kubernetes.lease-duration} (default 30s, whole seconds).
 *   <li>{@code kubernetes.renew-deadline} (default 20s).
 *   <li>{@code kubernetes.retry-period} (default 5s).
 *   <li>{@code kubernetes.reacquire-backoff} (default 3s).
 * </ul>
 *
 * <p>The coordinator is inactive unless {@code role} is set. For an opted-in role, {@code mode}
 * defaults to {@code static}; a Kubernetes consumer must explicitly select {@code kubernetes}. The
 * timings must satisfy fabric8's two constraints: {@code lease-duration > renew-deadline} and
 * {@code renew-deadline > retry-period + ceil(1.2 x retry-period)}.
 *
 * <p>A leader that stops renewing revokes itself locally at most {@code renew-deadline +
 * retry-period} after its last renewal, so the first constraint bounds how far that revoke can
 * trail the Lease's expiry to one retry period. With the defaults, {@code renew-deadline +
 * retry-period} (25s) is below {@code lease-duration} (30s), so the revoke precedes the expiry;
 * keep that relation when changing the timings. It is documented rather than enforced, because
 * leadership is not a fence either way.
 */
@ConfigurationProperties("opencop.leadership")
public record LeadershipProperties(
    LeadershipRole role, @DefaultValue("static") Mode mode, @DefaultValue Kubernetes kubernetes) {

  private static final String KUBERNETES_PREFIX = "opencop.leadership.kubernetes.";

  public LeadershipProperties {
    // Boot converts the scalar opencop.leadership.role through LeadershipRole's single-String
    // canonical constructor, so an invalid role already fails binding with that message.
    Objects.requireNonNull(role, "opencop.leadership.role must be set");
    Objects.requireNonNull(kubernetes, "opencop.leadership.kubernetes");
    if (mode == null) {
      throw new IllegalArgumentException("opencop.leadership.mode must be static or kubernetes");
    }
    kubernetes = kubernetes.withDefaultLeaseName(role.defaultLeaseName());
  }

  /** Explicit deployment choice; never detected from the environment or replica count. */
  public enum Mode {
    /** Granted once at startup and kept until shutdown; no Kubernetes client, no Lease. */
    STATIC,
    /** Contends for a pre-created Kubernetes Lease named for the role. */
    KUBERNETES
  }

  /**
   * Lease-mode settings; ignored in static mode but still validated. {@code reacquireBackoff} must
   * be positive: it is also the pause after a failed preflight, so zero would poll the API server
   * in a tight loop.
   */
  public record Kubernetes(
      String leaseName,
      String namespace,
      @DefaultValue("/var/run/secrets/kubernetes.io/serviceaccount") Path serviceAccountDir,
      @DefaultValue("https://kubernetes.default.svc") URI apiServerUrl,
      @DefaultValue("30s") Duration leaseDuration,
      @DefaultValue("20s") Duration renewDeadline,
      @DefaultValue("5s") Duration retryPeriod,
      @DefaultValue("3s") Duration reacquireBackoff) {

    /** fabric8's {@code LeaderElector.JITTER_FACTOR}, used by its own timing validation. */
    private static final double FABRIC8_JITTER_FACTOR = 1.2;

    // The smallest renew deadline and retry period fabric8 accepts: it works in whole milliseconds.
    private static final Duration MINIMUM_PERIOD = Duration.ofMillis(1);

    public Kubernetes {
      leaseName = blankToNull(leaseName);
      namespace = blankToNull(namespace);
      require(serviceAccountDir != null, "service-account-dir must be set");
      requireApiServerUrl(apiServerUrl);
      require(leaseDuration != null, "lease-duration must be set");
      require(
          leaseDuration.compareTo(Duration.ofSeconds(1)) >= 0 && leaseDuration.toNanosPart() == 0,
          "lease-duration must be a whole number of seconds, at least 1s, got " + leaseDuration);
      require(
          leaseDuration.toSeconds() <= Integer.MAX_VALUE,
          "lease-duration must be at most "
              + Integer.MAX_VALUE
              + " seconds to fit the Kubernetes Lease field, got "
              + leaseDuration);
      require(
          renewDeadline != null && renewDeadline.compareTo(MINIMUM_PERIOD) >= 0,
          "renew-deadline must be at least 1ms, got " + renewDeadline);
      require(
          retryPeriod != null && retryPeriod.compareTo(MINIMUM_PERIOD) >= 0,
          "retry-period must be at least 1ms, got " + retryPeriod);
      require(
          reacquireBackoff != null && reacquireBackoff.isPositive(),
          "reacquire-backoff must be positive, got " + reacquireBackoff);
      require(
          leaseDuration.compareTo(renewDeadline) > 0,
          "renew-deadline must be shorter than "
              + KUBERNETES_PREFIX
              + "lease-duration, got renew-deadline "
              + renewDeadline
              + " and lease-duration "
              + leaseDuration);
      require(
          renewDeadline.compareTo(retryPeriod.plusMillis(retryJitterMillis(retryPeriod))) > 0,
          "renew-deadline must be longer than "
              + KUBERNETES_PREFIX
              + "retry-period plus "
              + FABRIC8_JITTER_FACTOR
              + " x retry-period, got renew-deadline "
              + renewDeadline
              + " and retry-period "
              + retryPeriod);
    }

    Kubernetes withDefaultLeaseName(String defaultLeaseName) {
      if (leaseName != null) {
        return this;
      }
      return new Kubernetes(
          defaultLeaseName,
          namespace,
          serviceAccountDir,
          apiServerUrl,
          leaseDuration,
          renewDeadline,
          retryPeriod,
          reacquireBackoff);
    }

    private static long retryJitterMillis(Duration retryPeriod) {
      // Same arithmetic as fabric8's LeaderElectorBuilder, so this check fails first and by name.
      return (long) Math.ceil(retryPeriod.toMillis() * FABRIC8_JITTER_FACTOR);
    }

    // Every Lease call carries the service-account token, so plain http is accepted only for a
    // loopback address (a local API proxy, or a test server); anywhere else the token would cross
    // the network in cleartext.
    private static void requireApiServerUrl(URI apiServerUrl) {
      require(apiServerUrl != null, "api-server-url must be set");
      var scheme = apiServerUrl.getScheme();
      require(
          apiServerUrl.isAbsolute()
              && ("https".equals(scheme)
                  || ("http".equals(scheme) && isLoopbackHost(apiServerUrl.getHost()))),
          "api-server-url must be an absolute https URL, or http to a loopback address, got "
              + apiServerUrl);
    }

    // Judged from the host as written, with no DNS lookup: a name other than localhost could
    // resolve anywhere, so only localhost and loopback IP literals count.
    private static boolean isLoopbackHost(String host) {
      if (host == null) {
        return false;
      }
      if ("localhost".equalsIgnoreCase(host)) {
        return true;
      }
      var literal =
          host.startsWith("[") && host.endsWith("]") ? host.substring(1, host.length() - 1) : host;
      try {
        return InetAddress.ofLiteral(literal).isLoopbackAddress();
      } catch (IllegalArgumentException _) {
        return false; // a host name, not an IP literal
      }
    }

    private static void require(boolean condition, String messageAfterPrefix) {
      if (!condition) {
        throw new IllegalArgumentException(KUBERNETES_PREFIX + messageAfterPrefix);
      }
    }

    private static String blankToNull(String value) {
      return value == null || value.isBlank() ? null : value.strip();
    }
  }
}
