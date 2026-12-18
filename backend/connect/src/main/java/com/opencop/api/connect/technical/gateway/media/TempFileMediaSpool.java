// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.media;

import com.opencop.api.connect.ports.gateway.media.MediaSpool;
import com.opencop.api.connect.ports.gateway.media.SpooledMedia;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.FileSystems;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileAttribute;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Spools media to a temporary file only the user Connect runs as reads or writes, hashing it with
 * SHA-256 as it is written. A file past its limit is deleted as soon as the limit is crossed.
 */
public final class TempFileMediaSpool implements MediaSpool {

  private static final Logger log = LoggerFactory.getLogger(TempFileMediaSpool.class);

  private static final String PREFIX = "connection-media-";

  /** How much of the stream is read and written at a time. */
  private static final int BUFFER_BYTES = 8_192;

  @Override
  public Optional<SpooledMedia> spool(InputStream content, long maxBytes) throws IOException {
    var file = Files.createTempFile(PREFIX, null, ownerOnly());
    try {
      var digest = sha256();
      long sizeBytes = 0;
      try (var written = Files.newOutputStream(file)) {
        var buffer = new byte[BUFFER_BYTES];
        int count;
        while ((count = content.read(buffer)) >= 0) {
          sizeBytes += count;
          if (sizeBytes > maxBytes) {
            break;
          }
          digest.update(buffer, 0, count);
          written.write(buffer, 0, count);
        }
      }
      if (sizeBytes > maxBytes) {
        discard(file);
        return Optional.empty();
      }
      return Optional.of(
          new SpooledFile(file, HexFormat.of().formatHex(digest.digest()), sizeBytes));
    } catch (IOException | RuntimeException failed) {
      discard(file);
      throw failed;
    }
  }

  private static MessageDigest sha256() {
    try {
      return MessageDigest.getInstance("SHA-256");
    } catch (NoSuchAlgorithmException missing) {
      throw new IllegalStateException("Every Java platform provides SHA-256", missing);
    }
  }

  /** In a temporary directory others share; a file system without POSIX keeps its default. */
  private static FileAttribute<?>[] ownerOnly() {
    if (!FileSystems.getDefault().supportedFileAttributeViews().contains("posix")) {
      return new FileAttribute<?>[0];
    }
    return new FileAttribute<?>[] {
      PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------"))
    };
  }

  private static void discard(Path file) {
    try {
      Files.deleteIfExists(file);
    } catch (IOException undeleted) {
      log.warn("Could not delete the spooled media {}: {}", file, undeleted.getMessage());
    }
  }

  private record SpooledFile(Path file, String sha256, long sizeBytes) implements SpooledMedia {

    @Override
    public InputStream open() throws IOException {
      return Files.newInputStream(file);
    }

    @Override
    public void close() {
      discard(file);
    }
  }
}
