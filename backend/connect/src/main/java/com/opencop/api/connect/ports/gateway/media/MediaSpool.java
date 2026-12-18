// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.gateway.media;

import java.io.IOException;
import java.io.InputStream;
import java.util.Optional;

/**
 * Spools the media a connection keeps to local storage, measuring and hashing it on the way, so it
 * is stored under the id its content names once it is read whole.
 */
public interface MediaSpool {

  /**
   * Spools the stream, read to its end, unless it holds more than that many bytes: the read stops
   * past them, and nothing is spooled.
   *
   * @return the spooled file, which the caller closes to discard; nothing when it is larger
   * @throws IOException when the stream fails or the file cannot be spooled
   */
  Optional<SpooledMedia> spool(InputStream content, long maxBytes) throws IOException;
}
