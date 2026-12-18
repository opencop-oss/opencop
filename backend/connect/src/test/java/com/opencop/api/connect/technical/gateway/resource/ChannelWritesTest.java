// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.resource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.opencop.api.connect.ports.usecase.connection.ConnectionWrites;
import java.io.IOException;
import java.io.InterruptedIOException;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class ChannelWritesTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000001");
  private static final UUID OTHER_SOURCE_ID =
      UUID.fromString("00000000-0000-4000-8000-000000000002");
  private static final byte[] PAYLOAD = {4, 2};
  private static final Duration AWAIT = Duration.ofSeconds(5);
  private static final Duration LONG_SEND = Duration.ofSeconds(30);
  private static final Duration SHORT_SEND = Duration.ofMillis(100);

  private final CountDownLatch writing = new CountDownLatch(1);
  private final CountDownLatch release = new CountDownLatch(1);
  private final AtomicBoolean writerInterrupted = new AtomicBoolean();
  private final AtomicReference<Throwable> restartedFor = new AtomicReference<>();
  private final CountDownLatch restarted = new CountDownLatch(1);
  private final CountDownLatch restartsHeld = new CountDownLatch(1);

  /** A connection whose writes block until released, as one whose upstream stopped reading. */
  private final ConnectionWrites blocking =
      new ConnectionWrites() {
        @Override
        public void send(UUID sourceId, byte[] payload) {
          writing.countDown();
          try {
            release.await();
          } catch (InterruptedException _) {
            writerInterrupted.set(true);
          }
        }

        @Override
        public void restart(UUID sourceId, Throwable reason) {
          restartedFor.set(reason);
          restarted.countDown();
          release.countDown();
        }
      };

  @AfterEach
  void releaseTheWriterAndRestarts() {
    release.countDown();
    restartsHeld.countDown();
  }

  /**
   * A socket write interrupted on a virtual thread closes the socket, so it is never interrupted.
   */
  @Test
  void interruptingTheWaitingThreadStopsTheWaitButNeverTheWrite() throws Exception {
    var writes = new ChannelWrites(blocking, LONG_SEND);
    var waited = new CompletableFuture<Throwable>();
    var waiter =
        Thread.ofVirtual()
            .start(
                () -> {
                  try {
                    writes.send(SOURCE_ID, PAYLOAD);
                    waited.complete(null);
                  } catch (IOException | RuntimeException failure) {
                    waited.complete(failure);
                  }
                });
    assertThat(writing.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();

    waiter.interrupt();

    assertThat(waited.get(AWAIT.toMillis(), TimeUnit.MILLISECONDS))
        .isInstanceOf(InterruptedIOException.class);
    assertThat(writerInterrupted).isFalse();
    assertThat(restarted.getCount()).isOne();
  }

  @Test
  void aWriteThatOutlivesTheSendTimeoutRestartsTheConnectionAndFailsTheSend() throws Exception {
    var writes = new ChannelWrites(blocking, SHORT_SEND);

    assertThatThrownBy(() -> writes.send(SOURCE_ID, PAYLOAD)).isInstanceOf(IOException.class);

    assertThat(restarted.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
    assertThat(restartedFor.get()).isInstanceOf(IOException.class);
  }

  @Test
  void aRefusalOrAFailedWriteReachesTheSender() throws IOException {
    var refused = mock(ConnectionWrites.class);
    doThrow(new IllegalStateException("Connection not connected"))
        .when(refused)
        .send(SOURCE_ID, PAYLOAD);
    var failed = mock(ConnectionWrites.class);
    doThrow(new IOException("broken pipe")).when(failed).send(SOURCE_ID, PAYLOAD);

    assertThatIllegalStateException()
        .isThrownBy(() -> new ChannelWrites(refused, LONG_SEND).send(SOURCE_ID, PAYLOAD))
        .withMessageContaining("not connected");
    assertThatThrownBy(() -> new ChannelWrites(failed, LONG_SEND).send(SOURCE_ID, PAYLOAD))
        .isInstanceOf(IOException.class)
        .hasMessage("broken pipe");
    verify(refused, never()).restart(any(), any());
    verify(failed, never()).restart(any(), any());
  }

  @Test
  void aWriterThatDiesFailsTheSendWithoutWaitingForTheTimeout() throws IOException {
    var dying = mock(ConnectionWrites.class);
    doThrow(new StackOverflowError()).when(dying).send(SOURCE_ID, PAYLOAD);
    var writes = new ChannelWrites(dying, LONG_SEND);

    assertTimeoutPreemptively(
        AWAIT,
        () ->
            assertThatThrownBy(() -> writes.send(SOURCE_ID, PAYLOAD))
                .isInstanceOf(IOException.class));
    verify(dying, never()).restart(any(), any());
  }

  /** The restart reconnects upstream, so it runs on no thread the other sends' timeouts share. */
  @Test
  void aRestartStillUnderwayHoldsBackNoOtherSendsTimeout() throws Exception {
    var restarts = new CountDownLatch(2);
    var stuckUpstream =
        new ConnectionWrites() {
          @Override
          public void send(UUID sourceId, byte[] payload) {
            awaitQuietly(release);
          }

          @Override
          public void restart(UUID sourceId, Throwable reason) {
            restarts.countDown();
            awaitQuietly(restartsHeld);
          }
        };
    var writes = new ChannelWrites(stuckUpstream, SHORT_SEND);

    sendAside(writes, SOURCE_ID);
    sendAside(writes, OTHER_SOURCE_ID);

    assertThat(restarts.await(AWAIT.toMillis(), TimeUnit.MILLISECONDS)).isTrue();
  }

  private static void sendAside(ChannelWrites writes, UUID sourceId) {
    Thread.ofVirtual()
        .start(
            () -> {
              try {
                writes.send(sourceId, PAYLOAD);
              } catch (IOException _) {
                // The send fails once its write outlives the timeout; the restart is what counts.
              }
            });
  }

  private static void awaitQuietly(CountDownLatch latch) {
    try {
      latch.await();
    } catch (InterruptedException _) {
      Thread.currentThread().interrupt();
    }
  }
}
