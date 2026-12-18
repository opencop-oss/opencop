// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.component.support.assertion;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import opencop.core.proto.websocket.SocketProtos.SocketMessage;

/** Frames of a source's event topic, and the replay commands sent around its first load. */
public final class EventTopicFrames {

  /** The user queue the replay's STARTING and FINISHED commands travel on. */
  public static final String USER_MESSAGES = "/user/queue/messages";

  /** The header naming what a frame on the event topic carries. */
  public static final String EVENT_TYPE = "event-type";

  /** The header naming the version of the frame's payload schema. */
  public static final String EVENT_VERSION = "event-version";

  /** The payload schema version every event-topic frame type has today. */
  public static final String FIRST_VERSION = "1";

  public static final String OBJECTS = "objects";

  private static final String EVENT_DESTINATION_PREFIX = "/topic/queue/event/";

  private EventTopicFrames() {}

  public static String eventDestination(UUID sourceId) {
    return EVENT_DESTINATION_PREFIX + sourceId;
  }

  /**
   * Whether the frame is a batch of objects, or carries no event type, such as a replay command or
   * an error. Subscribing to a source's event topic also sends frames of other types,
   * asynchronously and in any order with the objects: suites about the objects record only these,
   * so they can assert the object frames' own sequence.
   */
  public static boolean isObjectOrUntypedFrame(SocketMessage frame) {
    return !frame.containsHeaders(EVENT_TYPE)
        || OBJECTS.equals(frame.getHeadersOrThrow(EVENT_TYPE));
  }

  /** Asserts a replay command for the source, such as STARTING or FINISHED. */
  public static void assertReplayCommand(SocketMessage message, UUID sourceId, String state) {
    assertThat(message.getType()).isEqualTo(SocketMessage.Type.SEND);
    assertThat(message.getDestination()).isEqualTo(USER_MESSAGES);
    assertThat(message.getPayload().toString(StandardCharsets.UTF_8))
        .contains("\"source\":\"" + sourceId + "\"")
        .contains("\"state\":\"" + state + "\"");
  }
}
