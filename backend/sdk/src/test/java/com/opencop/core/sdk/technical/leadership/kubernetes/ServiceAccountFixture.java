// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership.kubernetes;

import com.opencop.core.sdk.technical.leadership.LeadershipProperties;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.util.Objects;

/**
 * A service-account mount in a temporary directory: {@code token}, {@code namespace} and {@code
 * ca.crt} (a committed public self-signed test certificate).
 */
public final class ServiceAccountFixture {

  private static final String TEST_CA_RESOURCE = "leadership/test-ca.crt";

  private final Path dir;

  private ServiceAccountFixture(Path dir) {
    this.dir = dir;
  }

  public static ServiceAccountFixture create(Path dir, String token, String namespace) {
    var fixture = new ServiceAccountFixture(dir);
    fixture.writeToken(token);
    try (var ca =
        Objects.requireNonNull(
            ServiceAccountFixture.class.getClassLoader().getResourceAsStream(TEST_CA_RESOURCE),
            TEST_CA_RESOURCE)) {
      Files.writeString(dir.resolve("namespace"), namespace);
      Files.copy(ca, dir.resolve("ca.crt"), StandardCopyOption.REPLACE_EXISTING);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    return fixture;
  }

  public Path dir() {
    return dir;
  }

  /** Replaces the token atomically, the way the kubelet swaps its symlink. */
  public void writeToken(String token) {
    try {
      var staged = Files.writeString(dir.resolve(".token.staged"), token);
      Files.move(
          staged,
          dir.resolve("token"),
          StandardCopyOption.ATOMIC_MOVE,
          StandardCopyOption.REPLACE_EXISTING);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** Default Lease timings for the {@code core} role, pointing at {@code apiServerUrl}. */
  public LeadershipProperties.Kubernetes settings(String apiServerUrl) {
    return settings(
        apiServerUrl,
        Duration.ofSeconds(30),
        Duration.ofSeconds(20),
        Duration.ofSeconds(5),
        Duration.ofSeconds(3));
  }

  /** Lease settings for the {@code core} role with explicit timings; the namespace is mounted. */
  public LeadershipProperties.Kubernetes settings(
      String apiServerUrl,
      Duration leaseDuration,
      Duration renewDeadline,
      Duration retryPeriod,
      Duration reacquireBackoff) {
    return new LeadershipProperties.Kubernetes(
        "opencop-core-leader",
        null,
        dir,
        URI.create(apiServerUrl),
        leaseDuration,
        renewDeadline,
        retryPeriod,
        reacquireBackoff);
  }
}
