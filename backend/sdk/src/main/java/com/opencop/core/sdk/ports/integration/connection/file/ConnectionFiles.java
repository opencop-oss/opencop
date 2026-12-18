// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.file;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.util.UUID;

/**
 * The files an integration keeps on one connection, to open or link, and only those. The files stay
 * until the integration deletes them, the connection is deleted, or it moves to another
 * integration.
 *
 * @see WritableConnectionFiles
 */
public interface ConnectionFiles {

  /**
   * Opens a file the integration keeps on this connection. The caller closes the stream.
   *
   * @throws IOException when the file cannot be read, or it keeps none with that id
   */
  InputStream open(UUID id) throws IOException;

  /**
   * A short-lived link that downloads a file the integration keeps on this connection straight from
   * storage, offered under the filename, for a caller who may have it to fetch without passing
   * through OpenCOP. Anyone holding the link can read the file until it expires.
   *
   * @throws IOException when no link can be made to the file
   */
  URI link(UUID id, String filename) throws IOException;
}
