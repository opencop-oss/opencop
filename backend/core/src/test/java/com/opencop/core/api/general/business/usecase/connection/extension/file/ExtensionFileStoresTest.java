// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension.file;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.business.model.Caller;
import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionExceptionCodes;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionManagementException;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.connection.spec.transport.UdpConfig;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.gateway.storage.ConnectionFileStorage;
import com.opencop.core.sdk.ports.integration.connection.file.ConnectionFiles;
import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class ExtensionFileStoresTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000001");
  private static final UUID FILE_ID = UUID.fromString("00000000-0000-4000-8000-000000000002");
  private static final IntegrationConnectionSchemaReference INTEGRATION =
      new IntegrationConnectionSchemaReference(
          UUID.fromString("00000000-0000-4000-8000-000000000011"), 1);
  private static final URI LINK = URI.create("https://blobs.example.test/file?sig=signed");

  private final GuardedConnectionWrites writes = mock(GuardedConnectionWrites.class);
  private WritableConnectionFiles connectionFiles;
  private ExtensionFileStores stores;
  private Optional<HeldConnection> held =
      Optional.of(new HeldConnection(false, INTEGRATION.integrationId()));

  @BeforeEach
  void setUp() {
    var storage = mock(ConnectionFileStorage.class);
    connectionFiles = mock(WritableConnectionFiles.class);
    when(storage.forConnection(SOURCE_ID, INTEGRATION.integrationId())).thenReturn(connectionFiles);
    when(writes.holding(any(), any()))
        .thenAnswer(
            invocation ->
                invocation.<Function<Optional<HeldConnection>, Object>>getArgument(1).apply(held));
    stores = new ExtensionFileStores(storage, writes);
  }

  @Test
  void anOperationThatMayWriteStoresAndDeletesTheIntegrationsFiles() throws IOException {
    when(connectionFiles.put(any())).thenReturn(FILE_ID);
    var files = stores.lend(scope());

    assertThat(files.put(new ByteArrayInputStream(new byte[] {1}))).isEqualTo(FILE_ID);
    files.delete(FILE_ID);

    verify(connectionFiles).delete(FILE_ID);
  }

  /** As any write to a connection bound to another integration than the one invoked. */
  @Test
  void aFileStoredAsTheConnectionMovedIsRefusedAndDeletedAgain() throws IOException {
    when(connectionFiles.put(any())).thenReturn(FILE_ID);
    held = Optional.of(new HeldConnection(false, UUID.randomUUID()));
    var files = stores.lend(scope());

    assertThatThrownBy(() -> files.put(new ByteArrayInputStream(new byte[] {1})))
        .isInstanceOfSatisfying(
            ConnectionManagementException.class,
            error ->
                assertThat(error.getCode())
                    .isEqualTo(ConnectionExceptionCodes.INTEGRATION_UNAVAILABLE.code()));
    verify(connectionFiles).delete(FILE_ID);
  }

  @Test
  void lentFilesOpenAndLinkTheIntegrationsFiles() throws IOException {
    when(connectionFiles.link(FILE_ID, "ops.zip")).thenReturn(LINK);
    ConnectionFiles files = stores.lend(scope());

    assertThat(files.link(FILE_ID, "ops.zip")).isEqualTo(LINK);
    files.open(FILE_ID);

    verify(connectionFiles).open(FILE_ID);
    verify(connectionFiles).link(FILE_ID, "ops.zip");
  }

  private static ExtensionScope scope() {
    return new ExtensionScope(
        SOURCE_ID,
        INTEGRATION,
        new Object(),
        new ConnectionSpec(new UdpConfig("remote.example", 4242, null)),
        ref -> null,
        "files",
        new Caller(UUID.randomUUID(), "Ada Lovelace", null, false));
  }
}
