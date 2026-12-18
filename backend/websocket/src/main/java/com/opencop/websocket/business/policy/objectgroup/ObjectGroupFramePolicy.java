// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.business.policy.objectgroup;

/** How Object Group frames, snapshots and changes alike, go on the wire. */
public final class ObjectGroupFramePolicy {

  // A frame encoded to more bytes than this is gzip-compressed. A snapshot of tens of thousands of
  // Memberships, or a changes frame whose members operation lists as many, would otherwise near the
  // session's send buffer, which closes the session when frames queue past it, as they can while
  // the first load is sent too.
  private static final int COMPRESSION_THRESHOLD_BYTES = 64 * 1024;

  private ObjectGroupFramePolicy() {}

  /** Whether a frame with this encoded payload is gzip-compressed. */
  public static boolean compressed(byte[] payload) {
    return payload.length > COMPRESSION_THRESHOLD_BYTES;
  }
}
