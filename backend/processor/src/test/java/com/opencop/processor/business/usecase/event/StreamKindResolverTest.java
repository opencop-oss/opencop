// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import static org.assertj.core.api.Assertions.assertThat;

import com.github.benmanes.caffeine.cache.Caffeine;
import com.opencop.core.sdk.model.media.StreamKind;
import com.opencop.processor.ports.gateway.ContentTypeProbe;
import java.net.URI;
import java.time.Duration;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

class StreamKindResolverTest {

  private final AtomicInteger probeCalls = new AtomicInteger();

  private StreamKindResolver resolver(ContentTypeProbe probe) {
    return new StreamKindResolver(
        probe, Runnable::run, Caffeine.newBuilder().build(), Duration.ofSeconds(5));
  }

  private StreamKind resolve(String contentType, String url) {
    return resolver(
            uri -> {
              probeCalls.incrementAndGet();
              return Optional.ofNullable(contentType);
            })
        .resolve(URI.create(url))
        .join()
        .orElse(null);
  }

  @Test
  void rtspSchemeAndKnownExtensionsNeverProbe() {
    assertThat(resolve(null, "rtsp://cam/live")).isEqualTo(StreamKind.RTSP);
    assertThat(resolve(null, "rtsps://cam/live")).isEqualTo(StreamKind.RTSP);
    assertThat(resolve(null, "srt://relay:9000?streamid=a")).isEqualTo(StreamKind.SRT);
    assertThat(resolve(null, "https://h/live.m3u8")).isEqualTo(StreamKind.HLS);
    assertThat(resolve(null, "https://h/live.TS")).isEqualTo(StreamKind.MPEGTS);
    assertThat(probeCalls).hasValue(0);
  }

  @Test
  void mapsProbedContentTypes() {
    assertThat(resolve("multipart/x-mixed-replace; boundary=f", "https://h/a"))
        .isEqualTo(StreamKind.MJPEG);
    assertThat(resolve("application/vnd.apple.mpegurl", "https://h/b")).isEqualTo(StreamKind.HLS);
    assertThat(resolve("video/mp2t", "https://h/c")).isEqualTo(StreamKind.MPEGTS);
  }

  @Test
  void guessesMpegTsForAnOpaqueContentTypeButNotForPagesOrWhenTheProbeFindsNothing() {
    assertThat(resolve("application/octet-stream", "https://h/e")).isEqualTo(StreamKind.MPEGTS);
    assertThat(resolve("video/x-unknown", "https://h/g")).isEqualTo(StreamKind.MPEGTS);
    assertThat(resolve("text/html; charset=utf-8", "https://h/h")).isNull();
    assertThat(resolve("application/json", "https://h/i")).isNull();
    assertThat(resolve(null, "https://h/d")).isNull();
  }

  @Test
  void yieldsNothingWhenProbeThrows() {
    var kind =
        resolver(
                uri -> {
                  throw new IllegalStateException("boom");
                })
            .resolve(URI.create("https://h/f"))
            .join();
    assertThat(kind).isEmpty();
  }

  @Test
  void probesEachUrlOnce() {
    var resolver =
        resolver(
            uri -> {
              probeCalls.incrementAndGet();
              return Optional.of("multipart/x-mixed-replace");
            });
    resolver.resolve(URI.create("https://h/g")).join();
    resolver.resolve(URI.create("https://h/g")).join();
    assertThat(probeCalls).hasValue(1);
  }

  @Test
  void sharesAnInFlightProbeBetweenCallers() throws Exception {
    var release = new CountDownLatch(1);
    var executor = Executors.newSingleThreadExecutor();
    try {
      var resolver =
          new StreamKindResolver(
              uri -> {
                probeCalls.incrementAndGet();
                try {
                  release.await(5, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                  Thread.currentThread().interrupt();
                }
                return Optional.of("multipart/x-mixed-replace");
              },
              executor,
              Caffeine.newBuilder().build(),
              Duration.ofSeconds(10));

      var first = resolver.resolve(URI.create("https://h/shared"));
      var second = resolver.resolve(URI.create("https://h/shared"));
      assertThat(second).isSameAs(first);
      release.countDown();

      assertThat(first.get(5, TimeUnit.SECONDS)).contains(StreamKind.MJPEG);
      assertThat(probeCalls).hasValue(1);
    } finally {
      executor.shutdownNow();
    }
  }

  @Test
  void yieldsNothingWhenTheProbeOutlastsItsDeadline() {
    var executor = Executors.newSingleThreadExecutor();
    try {
      var resolver =
          new StreamKindResolver(
              uri -> {
                try {
                  Thread.sleep(2_000);
                } catch (InterruptedException e) {
                  Thread.currentThread().interrupt();
                }
                return Optional.of("multipart/x-mixed-replace");
              },
              executor,
              Caffeine.newBuilder().build(),
              Duration.ofMillis(100));

      CompletableFuture<Optional<StreamKind>> kind = resolver.resolve(URI.create("https://h/slow"));

      assertThat(kind.join()).isEmpty();
    } finally {
      executor.shutdownNow();
    }
  }
}
