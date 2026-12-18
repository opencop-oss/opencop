// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import com.github.benmanes.caffeine.cache.Cache;
import com.opencop.core.sdk.model.media.StreamKind;
import com.opencop.processor.ports.gateway.ContentTypeProbe;
import java.net.URI;
import java.time.Duration;
import java.util.Locale;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Determines the {@link StreamKind} of a stream URL. The scheme and path decide when they can
 * ({@code rtsp(s)://}, {@code srt://}, {@code .m3u8}, {@code .ts}); any other http(s) URL is probed
 * once for its {@code Content-Type} off the calling thread. A probe that answers with an
 * unrecognised type falls back to {@link #FALLBACK_KIND}; a probe that fails yields empty, so
 * nothing is guessed and the caller retries on a later claim window.
 *
 * <p>Results are cached per URL, and a probe already in flight is shared by concurrent callers.
 */
public class StreamKindResolver {

  private static final Logger log = LoggerFactory.getLogger(StreamKindResolver.class);

  /** Best guess when nothing identifies the stream; TAK video feeds are MPEG-TS in practice. */
  public static final StreamKind FALLBACK_KIND = StreamKind.MPEGTS;

  private final ContentTypeProbe probe;
  private final Executor executor;
  private final Cache<String, CompletableFuture<Optional<StreamKind>>> cache;
  private final Duration probeDeadline;

  /**
   * @param probeDeadline total time one probe may take, queueing included; the probe's own socket
   *     timeouts bound each read, not the whole request
   */
  public StreamKindResolver(
      ContentTypeProbe probe,
      Executor executor,
      Cache<String, CompletableFuture<Optional<StreamKind>>> cache,
      Duration probeDeadline) {
    this.probe = probe;
    this.executor = executor;
    this.cache = cache;
    this.probeDeadline = probeDeadline;
  }

  public CompletableFuture<Optional<StreamKind>> resolve(URI uri) {
    var scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
    if (scheme.equals("rtsp") || scheme.equals("rtsps")) {
      return CompletableFuture.completedFuture(Optional.of(StreamKind.RTSP));
    }
    if (scheme.equals("srt")) return CompletableFuture.completedFuture(Optional.of(StreamKind.SRT));
    var path = uri.getPath() == null ? "" : uri.getPath().toLowerCase(Locale.ROOT);
    if (path.endsWith(".m3u8"))
      return CompletableFuture.completedFuture(Optional.of(StreamKind.HLS));
    if (path.endsWith(".ts"))
      return CompletableFuture.completedFuture(Optional.of(StreamKind.MPEGTS));

    var key = uri.toString();
    var future = cache.get(key, k -> probeAsync(uri));
    if (future.isCompletedExceptionally()) {
      // A rejected follow-up step fails the future; a failure like that is not a probe verdict.
      cache.asMap().remove(key, future);
      future = cache.get(key, k -> probeAsync(uri));
    }
    return future;
  }

  /**
   * The follow-up runs on the probe executor: {@code orTimeout} completes on the JDK's shared delay
   * thread, which must not carry the caller's blocking database save.
   */
  private CompletableFuture<Optional<StreamKind>> probeAsync(URI uri) {
    return CompletableFuture.supplyAsync(() -> probe.contentType(uri), executor)
        .orTimeout(probeDeadline.toMillis(), TimeUnit.MILLISECONDS)
        .handleAsync(
            (contentType, e) -> {
              if (e != null || contentType.isEmpty()) {
                log.debug("Stream kind probe failed, not attaching: {}", e);
                return Optional.<StreamKind>empty();
              }
              return fromContentType(contentType.get());
            },
            executor);
  }

  private static Optional<StreamKind> fromContentType(String contentType) {
    var type = contentType.toLowerCase(Locale.ROOT);
    if (type.contains("multipart/x-mixed-replace") || type.startsWith("image/jpeg")) {
      return Optional.of(StreamKind.MJPEG);
    }
    if (type.contains("mpegurl")) return Optional.of(StreamKind.HLS);
    if (type.contains("mp2t") || type.startsWith("video/mpeg")) {
      return Optional.of(StreamKind.MPEGTS);
    }
    // Web pages and API answers are not streams; only a type that could still be video falls back.
    if (type.startsWith("text/") || type.contains("json") || type.contains("html")) {
      return Optional.empty();
    }
    return Optional.of(FALLBACK_KIND);
  }
}
