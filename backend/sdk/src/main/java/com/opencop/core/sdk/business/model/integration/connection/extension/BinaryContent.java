// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection.extension;

import java.io.IOException;
import java.io.InputStream;
import java.util.Objects;

/**
 * Bytes an extension operation answers with, such as a file it fetched for the caller. The host
 * copies them to the response as it reads them, so the operation never holds them all, and closes
 * the content once the copy ends, whether it completed or not.
 *
 * <p>The response announces no length: a read that fails part-way then leaves the response without
 * its end, which every client reports as a failed transfer. With a length announced, what the
 * server appends to a failed response could make up the missing bytes and pass for the file.
 *
 * <p>What the bytes are is declared once, by the operation's {@link ExtensionResponse#binary}
 * response, which the API document publishes too.
 *
 * @param filename the name the caller is offered to save it under; the host sanitizes it
 * @param content the bytes, read once
 */
public record BinaryContent(String filename, InputStream content) implements AutoCloseable {

  public BinaryContent {
    Objects.requireNonNull(filename, "filename");
    Objects.requireNonNull(content, "content");
  }

  @Override
  public void close() throws IOException {
    content.close();
  }
}
