// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.component.websocket;

import static com.opencop.websocket.component.support.assertion.EventTopicFrames.EVENT_TYPE;
import static com.opencop.websocket.component.support.assertion.EventTopicFrames.OBJECTS;
import static com.opencop.websocket.component.support.assertion.EventTopicFrames.eventDestination;
import static com.opencop.websocket.component.support.assertion.ObjectGroupFrames.assertObjectGroupSnapshotFrame;
import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.websocket.business.model.objectgroup.ObjectGroupSnapshot;
import com.opencop.websocket.component.support.AbstractWebSocketComponentIT;
import com.opencop.websocket.component.support.fixture.RecordingBinaryWebSocketHandler;
import com.opencop.websocket.ports.gateway.objectgroup.ObjectGroupSnapshotReader;
import com.opencop.websocket.technical.gateway.objectgroup.JpaObjectGroupSnapshotReader;
import com.opencop.websocket.technical.gateway.objectgroup.ObjectGroupSnapshotJpaRepository;
import com.opencop.websocket.technical.spring.websocket.UserSession;
import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import opencop.core.proto.websocket.SocketProtos.SocketMessage;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.socket.WebSocketSession;

/**
 * A subscription whose Object Group Snapshot cannot be read ends, the topic's objects with it, so
 * the client subscribes again for a fresh one instead of ignoring every change without a snapshot.
 */
@Import(WebSocketObjectGroupSnapshotFailureComponentIT.FailingSnapshotReaderConfig.class)
class WebSocketObjectGroupSnapshotFailureComponentIT extends AbstractWebSocketComponentIT {

  private static final String OBJECT_ID = "object-1";

  @Autowired private FailingOnceSnapshotReader snapshotReader;

  @Test
  void aSnapshotThatCannotBeReadEndsTheSubscriptionUntilTheClientSubscribesAgain()
      throws Exception {
    UUID sourceId = UUID.randomUUID();
    // Cached but not indexed: a subscribe sends no first load, and a live update of it reaches
    // every subscriber.
    redisTemplate
        .opsForValue()
        .set(eventGeoCacheKeyLayout.sourceKeys(sourceId).eventKey(OBJECT_ID), objectPayload());
    var handler = new RecordingBinaryWebSocketHandler();
    WebSocketSession session = fixture.connect(websocketUrl(), handler);
    UUID userId = awaitCurrentUserId();
    seedActiveSourceAccess(sourceId, userId);
    snapshotReader.failNextReadOf(sourceId);

    fixture.send(session, fixture.subscribe(sourceId));

    var failure = awaitMessage(handler, "subscription failure");
    assertThat(failure.getType()).isEqualTo(SocketMessage.Type.ERROR);
    assertThat(failure.getHeadersMap())
        .containsEntry("code", "SUBSCRIPTION_FAILED")
        .containsEntry("operation", "SUBSCRIBE")
        .containsEntry("rejected-destination", eventDestination(sourceId));

    // Once another socket has this update, its broadcast is done, without the ended subscription.
    var otherSocket = subscribeOtherSocket(sourceId, userId);
    publishLiveUpdate(sourceId, OBJECT_ID);
    assertObjectFrame(awaitMessage(otherSocket, "live update on the other socket"));

    // The subscription ended, so this SUBSCRIBE is a new one rather than a repeat the server
    // ignores. Its snapshot arrives first: the update above never reached this socket.
    fixture.send(session, fixture.subscribe(sourceId));
    assertObjectGroupSnapshotFrame(awaitMessage(handler, "object group snapshot"), sourceId);

    publishLiveUpdate(sourceId, OBJECT_ID);
    assertObjectFrame(awaitMessage(handler, "live update after subscribing again"));
  }

  /**
   * Subscribes a socket of another user, as dev mode gives each socket, once it has its snapshot.
   */
  private RecordingBinaryWebSocketHandler subscribeOtherSocket(UUID sourceId, UUID firstUserId)
      throws Exception {
    var handler = new RecordingBinaryWebSocketHandler();
    WebSocketSession session = fixture.connect(websocketUrl(), handler);
    UUID otherUserId =
        awaitValue(
            () ->
                sessionRegistry.getUsersSessions().stream()
                    .map(UserSession::getUserId)
                    .filter(id -> !id.equals(firstUserId))
                    .findFirst()
                    .orElse(null),
            Objects::nonNull,
            fixture.defaultTimeout(),
            "the other socket's user");
    seedActiveSourceAccess(sourceId, otherUserId);
    fixture.send(session, fixture.subscribe(sourceId));
    assertObjectGroupSnapshotFrame(awaitMessage(handler, "other socket snapshot"), sourceId);
    return handler;
  }

  private void assertObjectFrame(SocketMessage frame) throws Exception {
    assertThat(frame.getHeadersMap()).containsEntry(EVENT_TYPE, OBJECTS);
    assertThat(readMultiPayload(frame)).containsExactly(objectPayload());
  }

  private static byte[] objectPayload() {
    return OBJECT_ID.getBytes(StandardCharsets.UTF_8);
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class FailingSnapshotReaderConfig {

    @Bean
    @Primary
    FailingOnceSnapshotReader failingOnceSnapshotReader(
        ObjectGroupSnapshotJpaRepository repository,
        PlatformTransactionManager transactionManager) {
      return new FailingOnceSnapshotReader(
          new JpaObjectGroupSnapshotReader(repository, transactionManager));
    }
  }

  /** Reads through the real reader, except for one read of each source told to fail. */
  static final class FailingOnceSnapshotReader implements ObjectGroupSnapshotReader {

    private final ObjectGroupSnapshotReader reader;
    private final Set<UUID> failingSources = ConcurrentHashMap.newKeySet();

    FailingOnceSnapshotReader(ObjectGroupSnapshotReader reader) {
      this.reader = reader;
    }

    void failNextReadOf(UUID sourceId) {
      failingSources.add(sourceId);
    }

    @Override
    public ObjectGroupSnapshot read(UUID sourceId) {
      if (failingSources.remove(sourceId)) {
        throw new IllegalStateException("Object Group Snapshot read failed");
      }
      return reader.read(sourceId);
    }
  }
}
