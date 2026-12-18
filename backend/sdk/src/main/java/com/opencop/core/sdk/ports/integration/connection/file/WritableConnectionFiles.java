// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.file;

import java.io.IOException;
import java.io.InputStream;
import java.util.UUID;

/**
 * The files an integration keeps on one connection, to store and delete as well. A file is stored
 * or deleted only while the connection is live and bound to the integration: one stored as it was
 * deleted or moved is refused, and not kept.
 */
public interface WritableConnectionFiles extends ConnectionFiles {

  /**
   * Stores the stream's content, read to its end, as a new file.
   *
   * @return the file's id, which the integration keeps to open or delete the file later
   * @throws IOException when the stream fails or the file cannot be stored
   * @throws RuntimeException the host's refusal, when the connection was deleted or moved to
   *     another integration meanwhile; nothing is kept
   */
  UUID put(InputStream content) throws IOException;

  /**
   * Deletes a file the integration keeps on this connection; deleting one it doesn't keep does
   * nothing.
   *
   * @throws IOException when the file cannot be deleted
   * @throws RuntimeException the host's refusal, when the connection was deleted or moved to
   *     another integration
   */
  void delete(UUID id) throws IOException;
}
