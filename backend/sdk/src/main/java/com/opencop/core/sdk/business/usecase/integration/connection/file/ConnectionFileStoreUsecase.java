// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.usecase.integration.connection.file;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.policy.integration.connection.ConnectionWritePolicy;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.net.URI;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * An integration's files on one connection, written under the host's write guard: a file is kept,
 * or deleted, only while the connection is live and bound to the integration. A file is uploaded
 * before the connection is held, so a long upload holds no archive or move up; one the guard then
 * refuses is deleted again, so nothing is left behind for a connection deleted or moved meanwhile.
 * A deletion runs while the connection is held. Reading takes no hold.
 */
public final class ConnectionFileStoreUsecase implements WritableConnectionFiles {

  private static final Logger log = LoggerFactory.getLogger(ConnectionFileStoreUsecase.class);

  private final WritableConnectionFiles files;
  private final UUID sourceId;
  private final UUID integrationId;
  private final GuardedConnectionWrites writes;
  private final Function<ConnectionRefusal, RuntimeException> refusal;

  /**
   * @param files the integration's files on the connection, as the host stores them
   * @param refusal how the caller answers a write the host refused
   */
  public ConnectionFileStoreUsecase(
      WritableConnectionFiles files,
      UUID sourceId,
      UUID integrationId,
      GuardedConnectionWrites writes,
      Function<ConnectionRefusal, RuntimeException> refusal) {
    this.files = Objects.requireNonNull(files, "files");
    this.sourceId = Objects.requireNonNull(sourceId, "sourceId");
    this.integrationId = Objects.requireNonNull(integrationId, "integrationId");
    this.writes = Objects.requireNonNull(writes, "writes");
    this.refusal = Objects.requireNonNull(refusal, "refusal");
  }

  @Override
  public UUID put(InputStream content) throws IOException {
    var id = files.put(content);
    ConnectionWriteAccess access;
    try {
      access = writes.holding(sourceId, held -> ConnectionWritePolicy.access(held, integrationId));
    } catch (RuntimeException unheld) {
      deleteUnkept(id);
      throw unheld;
    }
    if (access instanceof ConnectionWriteAccess.Refused(var reason)) {
      deleteUnkept(id);
      throw refusal.apply(reason);
    }
    return id;
  }

  @Override
  public InputStream open(UUID id) throws IOException {
    return files.open(id);
  }

  @Override
  public URI link(UUID id, String filename) throws IOException {
    return files.link(id, filename);
  }

  @Override
  public void delete(UUID id) throws IOException {
    ConnectionWriteAccess access;
    try {
      access =
          writes.holding(
              sourceId,
              held -> {
                var decided = ConnectionWritePolicy.access(held, integrationId);
                if (decided instanceof ConnectionWriteAccess.Granted) {
                  deleteHeld(id);
                }
                return decided;
              });
    } catch (UncheckedIOException failed) {
      throw failed.getCause();
    }
    if (access instanceof ConnectionWriteAccess.Refused(var reason)) {
      throw refusal.apply(reason);
    }
  }

  private void deleteHeld(UUID id) {
    try {
      files.delete(id);
    } catch (IOException failed) {
      throw new UncheckedIOException(failed);
    }
  }

  /**
   * Deletes a file the store did not keep: one refused, or whose connection could not be held, so
   * nothing refers to it. The archive or the move deletes the folder it was stored in too, once it
   * commits; deleting it here covers the upload that finished after that.
   */
  private void deleteUnkept(UUID id) {
    try {
      files.delete(id);
    } catch (IOException | RuntimeException undeleted) {
      log.warn(
          "File {} stored for connection {} but not kept could not be deleted again: {}",
          id,
          sourceId,
          undeleted.getMessage(),
          undeleted);
    }
  }
}
