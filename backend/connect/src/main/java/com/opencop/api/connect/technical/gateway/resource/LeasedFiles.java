// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.resource;

import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.util.UUID;

/** A connection's files, as a context lends them under its lease. */
final class LeasedFiles implements WritableConnectionFiles {

  private final WritableConnectionFiles files;
  private final Lease lease;

  LeasedFiles(WritableConnectionFiles files, Lease lease) {
    this.files = files;
    this.lease = lease;
  }

  @Override
  public UUID put(InputStream content) throws IOException {
    lease.check();
    return files.put(content);
  }

  @Override
  public InputStream open(UUID id) throws IOException {
    lease.check();
    return files.open(id);
  }

  @Override
  public URI link(UUID id, String filename) throws IOException {
    lease.check();
    return files.link(id, filename);
  }

  @Override
  public void delete(UUID id) throws IOException {
    lease.check();
    files.delete(id);
  }
}
