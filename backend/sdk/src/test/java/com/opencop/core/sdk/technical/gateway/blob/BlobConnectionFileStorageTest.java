// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.blob;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIOException;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.opencop.core.sdk.ports.gateway.blob.BlobClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class BlobConnectionFileStorageTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000001");
  private static final UUID OTHER_SOURCE_ID =
      UUID.fromString("00000000-0000-4000-8000-000000000002");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-000000000011");
  private static final UUID OTHER_INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-000000000012");
  private static final String ROOT = "connection-files/";
  private static final String FOLDER = ROOT + SOURCE_ID + "/" + INTEGRATION_ID + "/";
  private static final byte[] CONTENT = {1, 2, 3, 4, 5};

  private final Map<String, byte[]> blobs = new HashMap<>();
  private BlobClient blobClient;
  private BlobConnectionFileStorage storage;

  @BeforeEach
  void setUp() {
    blobClient = mock(BlobClient.class);
    doAnswer(
            invocation -> {
              try (InputStream content = invocation.getArgument(1)) {
                blobs.put(invocation.getArgument(0), content.readAllBytes());
              }
              return null;
            })
        .when(blobClient)
        .upload(anyString(), any(InputStream.class));
    when(blobClient.download(anyString()))
        .thenAnswer(invocation -> new ByteArrayInputStream(blobs.get(invocation.getArgument(0))));
    storage = new BlobConnectionFileStorage(blobClient);
  }

  @Test
  void keepsAFileUnderItsConnectionAndIntegrationAndOpensItAgain() throws IOException {
    var store = storage.forConnection(SOURCE_ID, INTEGRATION_ID);

    var id = store.put(new ByteArrayInputStream(CONTENT));

    assertThat(blobs).containsOnlyKeys(FOLDER + id);
    try (var opened = store.open(id)) {
      assertThat(opened.readAllBytes()).isEqualTo(CONTENT);
    }
  }

  /** So another host service reads, from the same store, the very file the connection kept. */
  @Test
  void locatesAFileWhereItsConnectionKeptIt() throws IOException {
    var id =
        storage.forConnection(SOURCE_ID, INTEGRATION_ID).put(new ByteArrayInputStream(CONTENT));

    assertThat(blobs).containsKey(BlobConnectionFileStorage.blobKey(SOURCE_ID, INTEGRATION_ID, id));
    assertThat(BlobConnectionFileStorage.blobKey(SOURCE_ID, OTHER_INTEGRATION_ID, id))
        .isNotIn(blobs.keySet());
  }

  @Test
  void aConnectionReachesOnlyItsOwnFiles() throws IOException {
    var id =
        storage.forConnection(SOURCE_ID, INTEGRATION_ID).put(new ByteArrayInputStream(CONTENT));

    storage.forConnection(OTHER_SOURCE_ID, INTEGRATION_ID).delete(id);

    verify(blobClient).delete(ROOT + OTHER_SOURCE_ID + "/" + INTEGRATION_ID + "/" + id);
    assertThat(blobs).containsKey(FOLDER + id);
  }

  @Test
  void anIntegrationReachesOnlyItsOwnFilesOnTheConnection() throws IOException {
    var id =
        storage.forConnection(SOURCE_ID, INTEGRATION_ID).put(new ByteArrayInputStream(CONTENT));

    storage.forConnection(SOURCE_ID, OTHER_INTEGRATION_ID).delete(id);

    verify(blobClient).delete(ROOT + SOURCE_ID + "/" + OTHER_INTEGRATION_ID + "/" + id);
    assertThat(blobs).containsKey(FOLDER + id);
  }

  @Test
  void linksOnlyItsOwnConnectionsFileForAFewMinutes() throws IOException {
    var id = UUID.fromString("00000000-0000-4000-8000-000000000003");
    var signed = URI.create("https://blobs.example.test/connection-files/file?sig=signed");
    when(blobClient.readLink(anyString(), anyString(), any(Duration.class))).thenReturn(signed);

    var link = storage.forConnection(SOURCE_ID, INTEGRATION_ID).link(id, "ops.zip");

    assertThat(link).isEqualTo(signed);
    var lifetime = ArgumentCaptor.forClass(Duration.class);
    verify(blobClient).readLink(eq(FOLDER + id), eq("ops.zip"), lifetime.capture());
    assertThat(lifetime.getValue()).isPositive().isLessThanOrEqualTo(Duration.ofMinutes(5));
  }

  @Test
  void aLinkThatCannotBeSignedFailsAsTheFileCannotBeRead() {
    when(blobClient.readLink(anyString(), anyString(), any(Duration.class)))
        .thenThrow(new IllegalStateException("no key to sign with"));
    var store = storage.forConnection(SOURCE_ID, INTEGRATION_ID);
    var id = UUID.fromString("00000000-0000-4000-8000-000000000003");

    assertThatIOException().isThrownBy(() -> store.link(id, "ops.zip"));
  }

  @Test
  void deletingEverythingOfAConnectionLeavesTheOthers() {
    storage.deleteAll(SOURCE_ID);

    verify(blobClient).deleteFolder(ROOT + SOURCE_ID + "/");
  }

  /** An integration the connection left takes its files with it: only its folder goes. */
  @Test
  void deletingAnIntegrationsFilesOnAConnectionDeletesOnlyItsFolder() {
    storage.deleteAll(SOURCE_ID, INTEGRATION_ID);

    verify(blobClient).deleteFolder(FOLDER);
  }
}
