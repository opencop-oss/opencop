// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.blob;

import com.opencop.core.sdk.ports.gateway.blob.BlobClient;
import com.opencop.core.sdk.ports.gateway.storage.ConnectionFileStorage;
import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.time.Duration;
import java.util.Objects;
import java.util.UUID;

/**
 * Keeps connections' files in blob storage, each connection under its own folder, and within it
 * each integration under its own: {@code connection-files/<sourceId>/<integrationId>/<fileId>}. A
 * file's path is built from the connection, the integration and the id the store chose, so an
 * integration can name only its own files on its own connection.
 */
public final class BlobConnectionFileStorage implements ConnectionFileStorage {

  /** How long a link to a file reads it: long enough to start a download asked for just now. */
  private static final Duration LINK_LIFETIME = Duration.ofMinutes(5);

  private static final String ROOT = "connection-files/";

  private final BlobClient blobClient;

  public BlobConnectionFileStorage(BlobClient blobClient) {
    this.blobClient = Objects.requireNonNull(blobClient, "blobClient");
  }

  @Override
  public WritableConnectionFiles forConnection(UUID sourceId, UUID integrationId) {
    return new Store(folder(sourceId, integrationId));
  }

  @Override
  public void deleteAll(UUID sourceId) {
    blobClient.deleteFolder(folder(sourceId));
  }

  @Override
  public void deleteAll(UUID sourceId, UUID integrationId) {
    blobClient.deleteFolder(folder(sourceId, integrationId));
  }

  /**
   * The blob one of the files an integration keeps on a connection is stored under, for another
   * host service to read it from the same store.
   */
  public static String blobKey(UUID sourceId, UUID integrationId, UUID file) {
    return folder(sourceId, integrationId) + Objects.requireNonNull(file, "file");
  }

  private static String folder(UUID sourceId) {
    return ROOT + Objects.requireNonNull(sourceId, "sourceId") + "/";
  }

  private static String folder(UUID sourceId, UUID integrationId) {
    return folder(sourceId) + Objects.requireNonNull(integrationId, "integrationId") + "/";
  }

  private final class Store implements WritableConnectionFiles {

    private final String folder;

    private Store(String folder) {
      this.folder = folder;
    }

    @Override
    public UUID put(InputStream content) throws IOException {
      var id = UUID.randomUUID();
      try {
        blobClient.upload(path(id), Objects.requireNonNull(content, "content"));
      } catch (RuntimeException e) {
        throw new IOException("The file could not be stored: " + e.getMessage(), e);
      }
      return id;
    }

    @Override
    public InputStream open(UUID id) throws IOException {
      try {
        return blobClient.download(path(id));
      } catch (RuntimeException e) {
        throw new IOException("The file could not be read: " + e.getMessage(), e);
      }
    }

    @Override
    public URI link(UUID id, String filename) throws IOException {
      try {
        return blobClient.readLink(path(id), filename, LINK_LIFETIME);
      } catch (RuntimeException e) {
        throw new IOException("No link could be made to the file: " + e.getMessage(), e);
      }
    }

    @Override
    public void delete(UUID id) throws IOException {
      try {
        blobClient.delete(path(id));
      } catch (RuntimeException e) {
        throw new IOException("The file could not be deleted: " + e.getMessage(), e);
      }
    }

    private String path(UUID id) {
      return folder + Objects.requireNonNull(id, "id");
    }
  }
}
