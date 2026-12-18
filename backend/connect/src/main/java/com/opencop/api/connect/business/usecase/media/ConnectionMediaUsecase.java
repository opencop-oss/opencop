// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.usecase.media;

import com.opencop.api.connect.ports.gateway.media.MediaSpool;
import com.opencop.api.connect.ports.gateway.media.SpooledMedia;
import com.opencop.api.connect.ports.usecase.media.ConnectionMediaStores;
import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.policy.integration.connection.ConnectionWritePolicy;
import com.opencop.core.sdk.business.policy.media.AttachmentFormat;
import com.opencop.core.sdk.business.policy.media.ContentMediaIdPolicy;
import com.opencop.core.sdk.model.media.AttachmentRefusal;
import com.opencop.core.sdk.model.media.KeptMediaFile;
import com.opencop.core.sdk.model.media.MediaBlobKey;
import com.opencop.core.sdk.model.media.MediaUsage;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.gateway.media.KeptMediaFiles;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import com.opencop.core.sdk.ports.integration.connection.ConnectionRefusedException;
import com.opencop.core.sdk.ports.integration.connection.media.KeptMedia;
import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Keeps the files a connection's capabilities bring as media of its source, as a user's upload is
 * checked: refused by its name's extension before it is read, and by its format's cap as it is
 * read. A file is stored as it is, once per source and content: spooled to be hashed, then, unless
 * kept already, uploaded before the connection is held, so a long upload holds no archive or move
 * up, and written while it is held. One the hold then refuses, or whose write fails, is left in the
 * media store, never deleted: the same file kept at the same time for the same source is uploaded
 * under the same key, and its kept row may already point at it.
 */
public final class ConnectionMediaUsecase implements ConnectionMediaStores {

  private static final Logger log = LoggerFactory.getLogger(ConnectionMediaUsecase.class);

  private final MediaSpool spool;
  private final MediaStore mediaStore;
  private final KeptMediaFiles keptFiles;
  private final GuardedConnectionWrites writes;

  public ConnectionMediaUsecase(
      MediaSpool spool,
      MediaStore mediaStore,
      KeptMediaFiles keptFiles,
      GuardedConnectionWrites writes) {
    this.spool = Objects.requireNonNull(spool, "spool");
    this.mediaStore = Objects.requireNonNull(mediaStore, "mediaStore");
    this.keptFiles = Objects.requireNonNull(keptFiles, "keptFiles");
    this.writes = Objects.requireNonNull(writes, "writes");
  }

  @Override
  public KeptMedia keep(UUID sourceId, UUID integrationId, String filename, InputStream content)
      throws IOException {
    var nameRefused = AttachmentFormat.refusalOfName(filename);
    if (nameRefused.isPresent()) {
      return new KeptMedia.Refused(nameRefused.get());
    }
    var format = AttachmentFormat.forFilename(filename).orElseThrow();
    var spooled = spool.spool(content, format.maxBytes());
    if (spooled.isEmpty()) {
      return new KeptMedia.Refused(AttachmentRefusal.TOO_LARGE);
    }
    try (var file = spooled.get()) {
      var sizeRefused = format.refusalOfSize(file.sizeBytes());
      if (sizeRefused.isPresent()) {
        return new KeptMedia.Refused(sizeRefused.get());
      }
      var mediaId = ContentMediaIdPolicy.sourceFileId(sourceId, file.sha256());
      if (!keptFiles.keptAmong(List.of(mediaId)).contains(mediaId)) {
        store(sourceId, integrationId, mediaId, filename, format, file);
      }
      return new KeptMedia.Kept(file.sha256());
    }
  }

  private void store(
      UUID sourceId,
      UUID integrationId,
      UUID mediaId,
      String filename,
      AttachmentFormat format,
      SpooledMedia file)
      throws IOException {
    var blobKey = MediaBlobKey.generate(mediaId, filename);
    try (var bytes = file.open()) {
      mediaStore.upload(blobKey, bytes, file.sizeBytes(), format.mimeType(), mediaId);
    }
    var kept =
        new KeptMediaFile(
            mediaId,
            blobKey,
            filename,
            format.contentType(),
            file.sizeBytes(),
            format.mimeType(),
            null);
    ConnectionWriteAccess access;
    try {
      access =
          writes.holding(
              sourceId,
              held -> {
                var decided = ConnectionWritePolicy.access(held, integrationId);
                if (decided instanceof ConnectionWriteAccess.Granted) {
                  keptFiles.keep(List.of(kept), MediaUsage.EVENT_DETAIL);
                }
                return decided;
              });
    } catch (RuntimeException unheld) {
      logUnkept(sourceId, blobKey, unheld.getMessage());
      throw unheld;
    }
    if (access instanceof ConnectionWriteAccess.Refused(var reason)) {
      logUnkept(sourceId, blobKey, "refused, " + reason);
      throw new ConnectionRefusedException(sourceId, reason);
    }
  }

  private static void logUnkept(UUID sourceId, String blobKey, String why) {
    log.warn(
        "Media {} stored for connection {} is not kept ({}); its file is left in the media store",
        blobKey,
        sourceId,
        why);
  }
}
