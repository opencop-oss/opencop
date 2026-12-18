// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.resource;

import com.opencop.api.connect.ports.usecase.connection.ConnectionWrites;
import java.io.IOException;
import java.io.InterruptedIOException;
import java.time.Duration;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Writes capabilities' payloads on their connections, each write on a thread of its own.
 *
 * <p>The capability's thread only waits for the write. Interrupting it, as its time limit does,
 * stops the wait but never the write: a thread interrupted while blocked in a socket write closes
 * that socket. A write still running after the send timeout, its upstream no longer reading, holds
 * every other write to the connection back, so the connection is restarted: closing its socket ends
 * the write.
 */
public final class ChannelWrites {

  private static final Logger log = LoggerFactory.getLogger(ChannelWrites.class);

  private static final ThreadFactory WRITER_THREADS =
      Thread.ofVirtual().name("connection-channel-write-", 0).factory();

  /** A restart reconnects upstream, too long to hold the thread every send's timeout fires on. */
  private static final ThreadFactory RESTART_THREADS =
      Thread.ofVirtual().name("connection-channel-restart-", 0).factory();

  private final ConnectionWrites writes;
  private final Duration sendTimeout;

  /**
   * @param sendTimeout how long a write may run before its connection is restarted
   */
  public ChannelWrites(ConnectionWrites writes, Duration sendTimeout) {
    this.writes = Objects.requireNonNull(writes, "writes");
    this.sendTimeout = Objects.requireNonNull(sendTimeout, "sendTimeout");
    if (sendTimeout.isZero() || sendTimeout.isNegative()) {
      throw new IllegalArgumentException("sendTimeout must be positive");
    }
  }

  /**
   * Writes the payload on the connection as it runs now, and waits for the write.
   *
   * @throws IllegalStateException when the connection does not run here or is not connected;
   *     nothing is written
   * @throws InterruptedIOException when the waiting thread is interrupted; the write goes on
   * @throws IOException when the write fails, or outlived the send timeout and the connection is
   *     restarted
   */
  void send(UUID sourceId, byte[] payload) throws IOException {
    var write = new CompletableFuture<Void>();
    WRITER_THREADS
        .newThread(
            () -> {
              try {
                writes.send(sourceId, payload);
                write.complete(null);
              } catch (IOException | RuntimeException failure) {
                write.completeExceptionally(failure);
              } finally {
                // An error neither branch caught still ends the wait; once finished, this does
                // nothing.
                write.completeExceptionally(new IOException("The write ended without finishing"));
              }
            })
        .start();
    write
        .orTimeout(sendTimeout.toMillis(), TimeUnit.MILLISECONDS)
        .whenComplete(
            (_, failure) -> {
              if (failure instanceof TimeoutException) {
                RESTART_THREADS.newThread(() -> restartStuck(sourceId)).start();
              }
            });
    await(write);
  }

  private void restartStuck(UUID sourceId) {
    log.warn(
        "Connection {} restarts: a write did not finish within {}, its upstream no longer reading",
        sourceId,
        sendTimeout);
    writes.restart(sourceId, new IOException("A write did not finish within " + sendTimeout));
  }

  private void await(CompletableFuture<Void> write) throws IOException {
    try {
      write.get();
    } catch (InterruptedException _) {
      Thread.currentThread().interrupt();
      throw new InterruptedIOException("Stopped waiting for the write, which goes on");
    } catch (ExecutionException failed) {
      throw rethrown(failed.getCause());
    }
  }

  private IOException rethrown(Throwable cause) {
    return switch (cause) {
      case TimeoutException _ ->
          new IOException(
              "The write did not finish within " + sendTimeout + "; the connection restarts",
              cause);
      case IOException failure -> failure;
      case RuntimeException failure -> throw failure;
      default -> new IOException(cause);
    };
  }
}
