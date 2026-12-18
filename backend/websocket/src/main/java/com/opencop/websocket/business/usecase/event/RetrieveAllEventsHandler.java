// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.business.usecase.event;

import com.opencop.core.sdk.technical.model.mapper.MultiPayloadMapper;
import com.opencop.core.sdk.technical.model.serializer.ProtobufSerializer;
import com.opencop.websocket.business.model.event.EventFrameType;
import com.opencop.websocket.ports.business.usecase.event.SessionEventHandler;
import com.opencop.websocket.ports.gateway.cache.geo.GeoEventReader;
import com.opencop.websocket.ports.gateway.websocket.SocketProducer;
import java.util.List;
import java.util.Map;
import opencop.core.proto.websocket.SocketProtos;
import tools.jackson.databind.ObjectMapper;

/**
 * Sends a source's cached objects to a session that subscribed to it, framed by STARTING and
 * FINISHED commands. Everything goes to the subscribing session alone, never to the user's other
 * sessions.
 */
public class RetrieveAllEventsHandler implements SessionEventHandler<String> {

  private static final String USER_MESSAGES = "/user/queue/messages";
  private static final int PAGE_SIZE = 5_000;
  // A page with more objects than this is gzip-compressed.
  private static final int COMPRESSED_PAGE_THRESHOLD = 1_000;

  private final SocketProducer webSocketProducer;
  private final GeoEventReader reader;
  private final ObjectMapper objectMapper;
  private final ProtobufSerializer<List<byte[]>, SocketProtos.SocketMessage.MultiPayload>
      serializer;

  RetrieveAllEventsHandler(
      final GeoEventReader reader,
      final SocketProducer webSocketProducer,
      final ObjectMapper objectMapper) {
    this.reader = reader;
    this.webSocketProducer = webSocketProducer;
    this.objectMapper = objectMapper;
    this.serializer =
        new ProtobufSerializer<>(
            new MultiPayloadMapper(), SocketProtos.SocketMessage.MultiPayload.class);
  }

  @Override
  public void handle(String sessionId, String source, String destination) {
    long offset = 0;

    var command = new Command(source, State.STARTING);
    webSocketProducer.sendToSession(
        sessionId, USER_MESSAGES, objectMapper.writeValueAsBytes(command), Map.of(), false);

    while (true) {
      var page = reader.readPage(source, offset, PAGE_SIZE);
      if (page.consumedMembers() == 0) {
        break;
      }

      var events = page.payloads();

      // A page the session no longer receives (it closed or unsubscribed) ends the load: nobody is
      // left to read the rest. FINISHED is still sent, to keep the commands paired.
      if (!events.isEmpty() && !sendPage(sessionId, destination, events)) {
        break;
      }

      offset += page.consumedMembers();
    }
    command = new Command(source, State.FINISHED);
    webSocketProducer.sendToSession(
        sessionId, USER_MESSAGES, objectMapper.writeValueAsBytes(command), Map.of(), false);
  }

  private boolean sendPage(String sessionId, String destination, List<byte[]> events) {
    return webSocketProducer.sendToSession(
        sessionId,
        destination,
        serializer.serialize(events),
        EventFrameType.OBJECTS.headers(),
        events.size() > COMPRESSED_PAGE_THRESHOLD);
  }

  private enum State {
    STARTING,
    FINISHED,
  }

  private record Command(String source, State state) {}
}
