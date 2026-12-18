// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.media;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;

/**
 * How a capability keeps files its connection brought as media of the connection's source, under
 * the upload rules every event attachment follows, and attaches them to the source's objects. A
 * file is stored as it is, once per source and content: keeping the same file again stores nothing.
 */
public interface ConnectionMedia {

  /**
   * Keeps the file the stream holds, read to its end, unless the upload rules refuse it, by its
   * name's extension or by its size against its format's cap.
   *
   * @param filename the file's name, whose extension types it
   * @return the file as kept, to attach by, or why the rules refuse it; a refused file is not kept
   * @throws IOException when the stream fails or the file cannot be stored
   * @throws IllegalStateException once the call the facility was lent for is over
   * @throws RuntimeException the host's refusal, when the connection was deleted or moved to
   *     another integration meanwhile; nothing is kept
   */
  KeptMedia keep(String filename, InputStream content) throws IOException;

  /**
   * Attaches kept files to the source's objects, in order with what the connection published
   * before: an object gets each file once, and none past the attachments an event may hold. A file
   * this source keeps no longer is not attached. It returns once the broker acknowledged them.
   *
   * @throws IllegalArgumentException when they are too many to travel together; none is attached
   * @throws IllegalStateException once the call the facility was lent for is over
   * @throws RuntimeException when the broker did not acknowledge them, or the wait was interrupted,
   *     which keeps the thread's interrupt
   */
  void attach(List<MediaAttachment> attachments);
}
