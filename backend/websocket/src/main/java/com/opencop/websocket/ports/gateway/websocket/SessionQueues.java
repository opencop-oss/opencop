// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.ports.gateway.websocket;

import java.util.Map;

/**
 * Hands frames to each websocket session's own queue. What is queued for one session goes out one
 * at a time, in the order it was queued, on that session's own thread; no session ever waits on
 * another's socket or queue.
 */
public interface SessionQueues {

  /**
   * Queues a frame with these headers for every local session subscribed to the destination,
   * encoded and compressed once for all of them, and returns without waiting on any socket. A
   * session whose queue is full has its subscription to the destination ended, so that its client
   * subscribes again for a fresh start.
   */
  void broadcast(String destination, byte[] event, Map<String, String> headers, boolean compress);
}
