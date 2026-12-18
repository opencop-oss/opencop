// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.gateway.websocket;

import java.util.UUID;

/** The event topic of a source, or of a layer: what the server sends about its objects. */
public final class EventTopicDestination {

  /** A source's event topic is this followed by the source's id. */
  public static final String PREFIX = "/topic/queue/event/";

  private EventTopicDestination() {}

  public static String of(UUID sourceId) {
    return PREFIX + sourceId;
  }
}
