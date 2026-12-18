// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.usecase.media;

import com.opencop.core.sdk.ports.integration.connection.ConnectionRefusedException;
import com.opencop.core.sdk.ports.integration.connection.media.KeptMedia;
import java.io.IOException;
import java.io.InputStream;
import java.util.UUID;

/**
 * Keeps the files the connections this instance runs bring as media of their sources, under the
 * upload rules every event attachment follows.
 */
public interface ConnectionMediaStores {

  /**
   * Keeps the file as media of the connection's source, unless the upload rules refuse it: stored
   * as it is, once per source and content, only while the connection is live and bound to the
   * integration. A file the source keeps already is not kept again, and is answered as kept without
   * the connection being held: attaching it checks the binding then.
   *
   * @return the file as kept, or why the rules refuse it; a refused file is not kept
   * @throws IOException when the stream fails or the file cannot be spooled
   * @throws ConnectionRefusedException when the connection was deleted or moved to another
   *     integration meanwhile; nothing is kept
   */
  KeptMedia keep(UUID sourceId, UUID integrationId, String filename, InputStream content)
      throws IOException;
}
