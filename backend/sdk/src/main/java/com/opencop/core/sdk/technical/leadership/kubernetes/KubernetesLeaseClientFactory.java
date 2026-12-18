// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import com.opencop.core.sdk.technical.leadership.LeadershipProperties;
import io.fabric8.kubernetes.client.ConfigBuilder;
import io.fabric8.kubernetes.client.KubernetesClient;
import io.fabric8.kubernetes.client.KubernetesClientBuilder;
import io.fabric8.kubernetes.client.KubernetesClientException;
import io.fabric8.kubernetes.client.OAuthTokenProvider;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Builds the in-cluster-only fabric8 client for Lease leadership from the mounted service account.
 *
 * <p>Local problems (unreadable token or CA, unresolvable namespace) fail here, at startup, with
 * the property to fix. The client never reads kubeconfig files, {@code KUBERNETES_*} environment
 * variables or fabric8 system properties, uses the JDK HTTP client, has no fabric8 retries and
 * re-reads the rotating token on every request.
 */
final class KubernetesLeaseClientFactory {

  // Connect and request timeout. fabric8 adds a fail-safe of min(timeout, 5 s), so one call is
  // bounded by about 6 s; the watchdog thresholds and RELEASE_WAIT are reasoned against that.
  static final Duration API_CALL_TIMEOUT = Duration.ofSeconds(3);

  // fabric8's internal name for its TRACE request logger; a null interceptor removes it. The name
  // is not public API, so KubernetesLeaseClientFactoryTest pins the removal across upgrades.
  private static final String FABRIC8_HTTP_LOGGING_INTERCEPTOR = "HttpLogging";

  private static final String SERVICE_ACCOUNT_DIR_PROPERTY =
      "opencop.leadership.kubernetes.service-account-dir";
  private static final String NAMESPACE_PROPERTY = "opencop.leadership.kubernetes.namespace";
  private static final String MODE_PROPERTY = "opencop.leadership.mode";
  // The files Kubernetes mounts into the service-account directory.
  private static final String TOKEN_FILE = "token";
  private static final String CA_CERTIFICATE_FILE = "ca.crt";
  private static final String NAMESPACE_FILE = "namespace";
  private static final String MOUNTED_TOKEN_HINT =
      "; kubernetes mode ("
          + MODE_PROPERTY
          + "=kubernetes) needs the pod to mount a service-account token";
  private static final Logger log = LoggerFactory.getLogger(KubernetesLeaseClientFactory.class);

  private final LeadershipProperties.Kubernetes settings;
  private final Clock clock;
  private final Path tokenFile;
  private final Path caFile;
  private final String initialToken;
  private final String namespace;

  KubernetesLeaseClientFactory(LeadershipProperties.Kubernetes settings, Clock clock) {
    this.settings = settings;
    this.clock = clock;
    var dir = settings.serviceAccountDir();
    this.tokenFile = dir.resolve(TOKEN_FILE);
    this.caFile = dir.resolve(CA_CERTIFICATE_FILE);
    this.initialToken = readInitialToken(tokenFile);
    requireReadableCaFile(caFile);
    this.namespace = resolveNamespace(settings.namespace(), dir.resolve(NAMESPACE_FILE));
  }

  String namespace() {
    return namespace;
  }

  KubernetesClient createClient() {
    var timeoutMillis = (int) API_CALL_TIMEOUT.toMillis();
    var config =
        new ConfigBuilder()
            .withAutoConfigure(false) // in-cluster only: never kubeconfig, env or system properties
            .withMasterUrl(settings.apiServerUrl().toString())
            .withNamespace(namespace)
            .withCaCertFile(caFile.toString())
            .withOauthTokenProvider(new MountedServiceAccountToken(tokenFile, initialToken, clock))
            .withConnectionTimeout(timeoutMillis)
            .withRequestTimeout(timeoutMillis)
            .withRequestRetryBackoffLimit(0) // the elector retries on its own period
            .build();
    KubernetesClient client;
    try {
      client =
          new KubernetesClientBuilder()
              .withConfig(config)
              // fabric8 adds an HTTP logging interceptor when that logger is at TRACE, and it
              // prints every request header, the Authorization bearer token included.
              .withHttpClientBuilderConsumer(
                  builder ->
                      builder.addOrReplaceInterceptor(FABRIC8_HTTP_LOGGING_INTERCEPTOR, null))
              .build();
    } catch (KubernetesClientException e) {
      throw new IllegalStateException(
          "Could not build the Kubernetes leadership client with CA certificate "
              + caFile
              + "; check "
              + SERVICE_ACCOUNT_DIR_PROPERTY,
          e);
    }
    log.info(
        "Kubernetes leadership client ready apiServer={} namespace={} httpClient={}",
        settings.apiServerUrl(),
        namespace,
        client.getHttpClient().getClass().getName());
    return client;
  }

  private static String readInitialToken(Path tokenFile) {
    String token;
    try {
      token = Files.readString(tokenFile).strip();
    } catch (IOException e) {
      throw new IllegalStateException(
          "Kubernetes service-account token "
              + tokenFile
              + " is unreadable; check "
              + SERVICE_ACCOUNT_DIR_PROPERTY
              + MOUNTED_TOKEN_HINT,
          e);
    }
    if (token.isEmpty()) {
      throw new IllegalStateException(
          "Kubernetes service-account token "
              + tokenFile
              + " is blank; check "
              + SERVICE_ACCOUNT_DIR_PROPERTY
              + MOUNTED_TOKEN_HINT);
    }
    return token;
  }

  private static void requireReadableCaFile(Path caFile) {
    if (!Files.isRegularFile(caFile) || !Files.isReadable(caFile)) {
      throw new IllegalStateException(
          "Kubernetes CA certificate "
              + caFile
              + " is missing or unreadable; check "
              + SERVICE_ACCOUNT_DIR_PROPERTY);
    }
  }

  private static String resolveNamespace(String configured, Path namespaceFile) {
    if (configured != null) {
      return configured;
    }
    String mounted;
    try {
      mounted = Files.readString(namespaceFile).strip();
    } catch (IOException e) {
      throw new IllegalStateException(
          "Kubernetes namespace is not configured and "
              + namespaceFile
              + " is unreadable; set "
              + NAMESPACE_PROPERTY,
          e);
    }
    if (mounted.isEmpty()) {
      throw new IllegalStateException(
          "Kubernetes namespace is not configured and "
              + namespaceFile
              + " is blank; set "
              + NAMESPACE_PROPERTY);
    }
    return mounted;
  }

  /**
   * Supplies the mounted service-account token to fabric8, which calls it before every request (and
   * again after an HTTP 401). The kubelet rotates the token by swapping a symlink, so the file is
   * re-read on every call.
   */
  static final class MountedServiceAccountToken implements OAuthTokenProvider {

    private static final Duration ERROR_LOG_INTERVAL = Duration.ofMinutes(1);

    private final Path tokenFile;
    private final Clock clock;
    private volatile String lastReadable;
    private Instant lastErrorLog; // guarded by this

    MountedServiceAccountToken(Path tokenFile, String initialToken, Clock clock) {
      this.tokenFile = tokenFile;
      this.lastReadable = initialToken;
      this.clock = clock;
    }

    // Never throws: an exception thrown into fabric8's request path during acquisition could end
    // an elector term without completing it, which is the hang the watchdog exists for. The last
    // readable token is still the best credential to try.
    @Override
    public String getToken() {
      try {
        var token = Files.readString(tokenFile).strip();
        if (!token.isEmpty()) {
          lastReadable = token;
          return token;
        }
        reportUnreadable(null);
      } catch (IOException | RuntimeException e) {
        reportUnreadable(e);
      }
      return lastReadable;
    }

    private synchronized void reportUnreadable(Exception cause) {
      var now = clock.instant();
      if (lastErrorLog != null
          && Duration.between(lastErrorLog, now).compareTo(ERROR_LOG_INTERVAL) < 0) {
        return;
      }
      lastErrorLog = now;
      if (cause == null) {
        log.error(
            "Kubernetes service-account token at {} is unreadable; reusing the last readable token",
            tokenFile);
      } else {
        log.error(
            "Kubernetes service-account token at {} is unreadable; reusing the last readable token",
            tokenFile,
            cause);
      }
    }
  }
}
