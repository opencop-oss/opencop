// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.gateway.media;

import java.io.IOException;
import java.io.InputStream;

/** A file spooled to local storage, as its content measured and named it. Closing discards it. */
public interface SpooledMedia extends AutoCloseable {

  /** The SHA-256 of its content, in lowercase hexadecimal. */
  String sha256();

  long sizeBytes();

  /** Reads it again from the start. The caller closes the stream. */
  InputStream open() throws IOException;

  @Override
  void close();
}
