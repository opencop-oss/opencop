// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.usecase.integration.connection.file;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.integration.connection.ConnectionRefusedException;
import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class ConnectionFileStoreUsecaseTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000001");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-000000000011");
  private static final UUID FILE_ID = UUID.fromString("00000000-0000-4000-8000-000000000021");

  private final WritableConnectionFiles files = mock(WritableConnectionFiles.class);
  private final GuardedConnectionWrites writes = mock(GuardedConnectionWrites.class);
  private final ConnectionFileStoreUsecase store =
      new ConnectionFileStoreUsecase(
          files,
          SOURCE_ID,
          INTEGRATION_ID,
          writes,
          reason -> new ConnectionRefusedException(SOURCE_ID, reason));
  private Optional<HeldConnection> held = Optional.of(new HeldConnection(false, INTEGRATION_ID));

  @BeforeEach
  void theGuardHoldsTheConnectionAsTheTestSays() throws IOException {
    when(writes.holding(any(), any()))
        .thenAnswer(
            invocation ->
                invocation.<Function<Optional<HeldConnection>, Object>>getArgument(1).apply(held));
    when(files.put(any())).thenReturn(FILE_ID);
  }

  @Test
  void aFileIsKeptWhileTheConnectionIsLiveAndBoundToTheIntegration() throws IOException {
    assertThat(store.put(new ByteArrayInputStream(new byte[] {1}))).isEqualTo(FILE_ID);

    verify(files, never()).delete(any());
  }

  /** Nothing is left behind for a connection deleted or moved while the file uploaded. */
  @Test
  void aFileTheGuardRefusesAfterItsUploadIsDeletedAgain() throws IOException {
    held = Optional.of(new HeldConnection(false, UUID.randomUUID()));

    assertThatThrownBy(() -> store.put(new ByteArrayInputStream(new byte[] {1})))
        .isInstanceOfSatisfying(
            ConnectionRefusedException.class,
            refused -> assertThat(refused.reason()).isEqualTo(ConnectionRefusal.REBOUND));
    verify(files).delete(FILE_ID);
  }

  @Test
  void aFileStoredAsTheConnectionWasDeletedIsRefusedAndDeletedAgain() throws IOException {
    held = Optional.of(new HeldConnection(true, INTEGRATION_ID));

    assertThatThrownBy(() -> store.put(new ByteArrayInputStream(new byte[] {1})))
        .isInstanceOfSatisfying(
            ConnectionRefusedException.class,
            refused -> assertThat(refused.reason()).isEqualTo(ConnectionRefusal.DELETED));
    verify(files).delete(FILE_ID);
  }

  /** Nothing refers to a file whose connection could not be held, so it is not kept either. */
  @Test
  void aFileWhoseConnectionCannotBeHeldIsDeletedAgain() throws IOException {
    doThrow(new IllegalStateException("database down")).when(writes).holding(any(), any());

    assertThatThrownBy(() -> store.put(new ByteArrayInputStream(new byte[] {1})))
        .hasMessage("database down");
    verify(files).delete(FILE_ID);
  }

  @Test
  void aFileIsDeletedOnlyWhileTheConnectionIsLive() throws IOException {
    store.delete(FILE_ID);
    verify(files).delete(FILE_ID);

    held = Optional.of(new HeldConnection(true, INTEGRATION_ID));
    var other = UUID.randomUUID();

    assertThatThrownBy(() -> store.delete(other))
        .isInstanceOfSatisfying(
            ConnectionRefusedException.class,
            refused -> assertThat(refused.reason()).isEqualTo(ConnectionRefusal.DELETED));
    verify(files, never()).delete(other);
  }

  @Test
  void readingTakesNoHold() throws IOException {
    store.open(FILE_ID);

    verify(files).open(FILE_ID);
    verify(writes, never()).holding(any(), any());
  }
}
