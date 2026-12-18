// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.component.redis;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.RETURNS_SELF;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.github.dockerjava.api.DockerClient;
import com.github.dockerjava.api.async.ResultCallback;
import com.github.dockerjava.api.command.ExecCreateCmd;
import com.github.dockerjava.api.command.ExecCreateCmdResponse;
import com.github.dockerjava.api.command.ExecStartCmd;
import com.github.dockerjava.api.command.InspectExecCmd;
import com.github.dockerjava.api.command.InspectExecResponse;
import com.github.dockerjava.api.model.Frame;
import com.github.dockerjava.api.model.StreamType;
import com.opencop.core.sdk.component.redis.LocalRedisClusterSupport.Output;
import java.io.Closeable;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.stubbing.Answer;
import org.testcontainers.containers.GenericContainer;

class LocalRedisClusterSupportTest {

  private static final Duration STREAM_END_CHECK = Duration.ofSeconds(2);

  private final GenericContainer<?> container = mock(GenericContainer.class);
  private final DockerClient client = mock(DockerClient.class);
  private final ExecCreateCmd create = mock(ExecCreateCmd.class, RETURNS_SELF);
  private final ExecStartCmd start = mock(ExecStartCmd.class);
  private final Closeable stream = mock(Closeable.class);

  @BeforeEach
  void configureExec() {
    when(container.getDockerClient()).thenReturn(client);
    when(container.getContainerId()).thenReturn("owned-container");
    when(client.execCreateCmd("owned-container")).thenReturn(create);
    var created = mock(ExecCreateCmdResponse.class);
    when(create.exec()).thenReturn(created);
    when(created.getId()).thenReturn("owned-exec");
    when(client.execStartCmd("owned-exec")).thenReturn(start);
  }

  @AfterEach
  void clearInterrupt() {
    Thread.interrupted();
  }

  @Test
  void checkedExec_success_preservesUtf8StdoutAndClosesStream() throws Exception {
    completesWith(0, "event 台\n", "diagnostic\n");

    assertThat(exec(Duration.ofSeconds(5))).isEqualTo("event 台\n");

    verify(create).withAttachStdout(true);
    verify(create).withAttachStderr(true);
    verify(create).withCmd("redis-cli", "PING");
    verify(stream, atLeastOnce()).close();
  }

  @Test
  void checkedExec_nonzeroExit_reportsStderrAndClosesStream() throws Exception {
    completesWith(7, "partial output", "connection failed\n");

    assertThatThrownBy(() -> exec(Duration.ofSeconds(5)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("redis-cli PING")
        .hasMessageContaining("stderr=connection failed");

    verify(stream, atLeastOnce()).close();
  }

  @Test
  void checkedExec_noCompletion_timesOutAndClosesWithoutInspectingExec() throws Exception {
    doAnswer(
            invocation -> {
              ResultCallback<Frame> callback = invocation.getArgument(0);
              callback.onStart(stream);
              return callback;
            })
        .when(start)
        .exec(any());

    assertThatThrownBy(() -> exec(Duration.ofMillis(100)))
        .isInstanceOf(LocalRedisClusterSupport.ExecTimeoutException.class)
        .hasMessageContaining("redis-cli PING");

    verify(stream, atLeastOnce()).close();
    verify(client, never()).inspectExecCmd(any());
  }

  @Test
  void checkedExec_interrupted_preservesInterruptAndClosesWithoutInspectingExec() throws Exception {
    doAnswer(
            invocation -> {
              ResultCallback<Frame> callback = invocation.getArgument(0);
              callback.onStart(stream);
              Thread.currentThread().interrupt();
              return callback;
            })
        .when(start)
        .exec(any());

    assertThatThrownBy(() -> exec(Duration.ofSeconds(5)))
        .isInstanceOf(IllegalStateException.class)
        .hasCauseInstanceOf(InterruptedException.class);

    assertThat(Thread.currentThread().isInterrupted()).isTrue();
    verify(stream, atLeastOnce()).close();
    verify(client, never()).inspectExecCmd(any());
  }

  @Test
  void checkedExec_asyncFailure_preservesFailureAndClosesWithoutInspectingExec() throws Exception {
    var failure = new IllegalStateException("broken exec stream");
    doAnswer(
            invocation -> {
              ResultCallback<Frame> callback = invocation.getArgument(0);
              callback.onStart(stream);
              callback.onError(failure);
              return callback;
            })
        .when(start)
        .exec(any());

    assertThatThrownBy(() -> exec(Duration.ofSeconds(5))).isSameAs(failure);

    verify(stream, atLeastOnce()).close();
    verify(client, never()).inspectExecCmd(any());
  }

  @Test
  void checkedExec_expiredBudget_doesNotStartAnotherCommand() {
    assertThatThrownBy(
            () ->
                LocalRedisClusterSupport.checkedExec(
                    container,
                    System.nanoTime() - 1,
                    STREAM_END_CHECK,
                    Output.READ,
                    "redis-cli",
                    "PING"))
        .isInstanceOf(LocalRedisClusterSupport.ExecTimeoutException.class);

    verifyNoInteractions(container, client, create, start, stream);
  }

  @Test
  void checkedExec_readStreamStaysOpenAfterExit_runsAgainAndReturnsCompleteStdout()
      throws Exception {
    doAnswer(staysOpen()).doAnswer(completes("PONG\n", "")).when(start).exec(any());
    inspectsAs(false, 0L);

    assertThat(execWithShortStreamCheck(Output.READ, Duration.ofSeconds(5))).isEqualTo("PONG\n");

    verify(create, times(2)).exec();
    verify(stream, atLeastOnce()).close();
  }

  @Test
  void checkedExec_streamEndsSoonAfterExit_returnsStdoutWithoutRunningAgain() throws Exception {
    var openStream = new AtomicReference<ResultCallback<Frame>>();
    doAnswer(
            invocation -> {
              ResultCallback<Frame> callback = invocation.getArgument(0);
              callback.onStart(stream);
              openStream.set(callback);
              return callback;
            })
        .when(start)
        .exec(any());
    var inspect = mock(InspectExecCmd.class);
    var exited = mock(InspectExecResponse.class);
    when(client.inspectExecCmd("owned-exec")).thenReturn(inspect);
    when(exited.isRunning()).thenReturn(false);
    when(exited.getExitCodeLong()).thenReturn(0L);
    // A slow daemon finishes delivering the output just after Docker first reports the exit.
    when(inspect.exec())
        .thenAnswer(
            invocation -> {
              var callback = openStream.getAndSet(null);
              if (callback != null) {
                callback.onNext(
                    new Frame(StreamType.STDOUT, "late\n".getBytes(StandardCharsets.UTF_8)));
                callback.onComplete();
              }
              return exited;
            });

    assertThat(execWithShortStreamCheck(Output.READ, Duration.ofSeconds(5))).isEqualTo("late\n");

    verify(create, times(1)).exec();
  }

  @Test
  void checkedExec_readStreamNeverEndsAfterExit_failsAfterBoundedRuns() throws Exception {
    doAnswer(staysOpen()).when(start).exec(any());
    inspectsAs(false, 0L);

    assertThatThrownBy(() -> execWithShortStreamCheck(Output.READ, Duration.ofSeconds(5)))
        .isInstanceOf(IllegalStateException.class)
        .isNotInstanceOf(LocalRedisClusterSupport.ExecTimeoutException.class)
        .hasMessageContaining("output stream stayed open in 3 runs: redis-cli PING");

    verify(create, times(3)).exec();
  }

  @Test
  void checkedExec_ignoredStreamStaysOpenAfterExit_trustsRecordedExitWithoutRunningAgain()
      throws Exception {
    doAnswer(staysOpen()).when(start).exec(any());
    inspectsAs(false, 0L);

    assertThat(execWithShortStreamCheck(Output.IGNORED, Duration.ofSeconds(5))).isEmpty();

    verify(create, times(1)).exec();
    verify(stream, atLeastOnce()).close();
  }

  @Test
  void checkedExec_ignoredStreamStaysOpenAfterFailedExit_reportsRecordedExitCode()
      throws Exception {
    doAnswer(staysOpen()).when(start).exec(any());
    inspectsAs(false, 7L);

    assertThatThrownBy(() -> execWithShortStreamCheck(Output.IGNORED, Duration.ofSeconds(5)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("redis-cli PING")
        .hasMessageContaining("exitCode=7");

    verify(create, times(1)).exec();
  }

  @Test
  void checkedExec_streamOpenWhileCommandRuns_waitsUntilDeadlineWithoutRunningAgain()
      throws Exception {
    doAnswer(staysOpen()).when(start).exec(any());
    inspectsAs(true, null);

    assertThatThrownBy(() -> execWithShortStreamCheck(Output.READ, Duration.ofMillis(300)))
        .isInstanceOf(LocalRedisClusterSupport.ExecTimeoutException.class)
        .hasMessageContaining("redis-cli PING");

    verify(create, times(1)).exec();
    verify(stream, atLeastOnce()).close();
  }

  private String exec(Duration timeout) {
    return LocalRedisClusterSupport.checkedExec(
        container,
        System.nanoTime() + timeout.toNanos(),
        STREAM_END_CHECK,
        Output.READ,
        "redis-cli",
        "PING");
  }

  private String execWithShortStreamCheck(Output output, Duration timeout) {
    return LocalRedisClusterSupport.checkedExec(
        container,
        System.nanoTime() + timeout.toNanos(),
        Duration.ofMillis(50),
        output,
        "redis-cli",
        "PING");
  }

  private Answer<Object> staysOpen() {
    return invocation -> {
      ResultCallback<Frame> callback = invocation.getArgument(0);
      callback.onStart(stream);
      return callback;
    };
  }

  private Answer<Object> completes(String stdout, String stderr) {
    return invocation -> {
      ResultCallback<Frame> callback = invocation.getArgument(0);
      callback.onStart(stream);
      callback.onNext(new Frame(StreamType.STDOUT, stdout.getBytes(StandardCharsets.UTF_8)));
      callback.onNext(new Frame(StreamType.STDERR, stderr.getBytes(StandardCharsets.UTF_8)));
      callback.onComplete();
      return callback;
    };
  }

  private void inspectsAs(boolean running, Long exitCode) {
    var inspect = mock(InspectExecCmd.class);
    var inspected = mock(InspectExecResponse.class);
    when(client.inspectExecCmd("owned-exec")).thenReturn(inspect);
    when(inspect.exec()).thenReturn(inspected);
    when(inspected.isRunning()).thenReturn(running);
    when(inspected.getExitCodeLong()).thenReturn(exitCode);
  }

  private void completesWith(long exitCode, String stdout, String stderr) {
    doAnswer(completes(stdout, stderr)).when(start).exec(any());
    inspectsAs(false, exitCode);
  }
}
