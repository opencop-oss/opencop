// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.business.model.event;

import java.util.Map;

/**
 * What a frame on a source's event topic carries. Every frame on that topic names its type in an
 * {@code event-type} header, so a client never has to infer it from the payload, and the version of
 * that type's payload schema in an {@code event-version} header.
 */
public enum EventFrameType {
  /** A batch of the source's objects, live or from the first load on subscribe. */
  OBJECTS("objects", 1),
  /** The source's Object Groups and Memberships, replacing what the client holds of them. */
  OBJECT_GROUPS_SNAPSHOT("object-groups.snapshot", 1),
  /**
   * One committed change to the source's Object Groups, applied on top of what the client holds.
   */
  OBJECT_GROUPS_CHANGES("object-groups.changes", 1);

  /** The header that names a frame's type. */
  private static final String TYPE_HEADER = "event-type";

  /** The header that names the version of the frame's payload schema. */
  private static final String VERSION_HEADER = "event-version";

  private final String value;
  private final int version;

  /**
   * @param version the version of the type's payload schema. A change an older client would misread
   *     raises it; one it can ignore, such as a new protobuf field, keeps it.
   */
  EventFrameType(String value, int version) {
    this.value = value;
    this.version = version;
  }

  /** The headers a frame of this type is sent with. */
  public Map<String, String> headers() {
    return Map.of(TYPE_HEADER, value, VERSION_HEADER, Integer.toString(version));
  }
}
