// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.component.websocket;

import static com.opencop.websocket.component.support.AuthenticatedWebSocketReplica.persistSecurityContext;
import static com.opencop.websocket.component.support.AuthenticatedWebSocketReplica.principal;
import static com.opencop.websocket.component.support.AuthenticatedWebSocketReplica.sessionCookieHeaders;
import static com.opencop.websocket.component.support.assertion.EventTopicFrames.EVENT_TYPE;
import static com.opencop.websocket.component.support.assertion.EventTopicFrames.OBJECTS;
import static com.opencop.websocket.component.support.assertion.EventTopicFrames.USER_MESSAGES;
import static com.opencop.websocket.component.support.assertion.EventTopicFrames.assertReplayCommand;
import static com.opencop.websocket.component.support.assertion.EventTopicFrames.eventDestination;
import static com.opencop.websocket.component.support.assertion.ObjectGroupFrames.assertObjectGroupSnapshotFrame;
import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.technical.gateway.cache.EventGeoCacheKeyLayout.SourceKeys;
import com.opencop.websocket.component.support.AbstractWebSocketComponentIT;
import com.opencop.websocket.component.support.assertion.EventTopicFrames;
import com.opencop.websocket.component.support.fixture.RecordingBinaryWebSocketHandler;
import com.opencop.websocket.technical.gateway.cache.Janitor;
import com.opencop.websocket.technical.spring.websocket.UserSession;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.session.web.http.CookieSerializer;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.WebSocketSession;

/**
 * Several sockets of one user, as tabs open on the same map: what one socket's subscribe sends goes
 * to it alone. They need a real authenticated handshake, since dev mode gives every socket a user
 * of its own.
 */
class WebSocketSameUserSubscribeComponentIT extends AbstractWebSocketComponentIT {

  private static final UUID USER_ID = UUID.fromString("0d3a6c0e-7f51-4a4e-9a8e-2f4c1b9d5e61");
  private static final long SESSION_GENERATION = 17;
  private static final Duration BACKING_SESSION_LIFETIME = Duration.ofMinutes(30);
  private static final String OBJECT_ID = "object-1";

  @Autowired private CookieSerializer cookieSerializer;
  @Autowired private SessionRepository<? extends Session> sessionRepository;

  // The Janitor would purge the seeded index members, whose scores are not real event times.
  @MockitoBean private Janitor janitor;

  @DynamicPropertySource
  static void registerAuthenticatedHandshake(DynamicPropertyRegistry registry) {
    registry.add("opencop.dev.mode", () -> "false");
    registry.add("spring.session.store-type", () -> "redis");
  }

  @Test
  void aSecondTabSubscribingGetsTheFirstLoadWithoutReplayingItToTheFirstTab() throws Exception {
    UUID sourceId = UUID.randomUUID();
    seedCachedObject(sourceId);
    seedCurrentAccount(USER_ID, SESSION_GENERATION);
    seedActiveSourceAccess(sourceId, USER_ID);
    WebSocketHttpHeaders sameUser = sameUserHeaders();

    var firstTab = new RecordingBinaryWebSocketHandler(EventTopicFrames::isObjectOrUntypedFrame);
    WebSocketSession first = fixture.connect(websocketUrl(), firstTab, sameUser);
    subscribeToSource(first, sourceId);
    awaitFirstLoad(firstTab, sourceId, "first tab");

    var secondTab = new RecordingBinaryWebSocketHandler(EventTopicFrames::isObjectOrUntypedFrame);
    WebSocketSession second = fixture.connect(websocketUrl(), secondTab, sameUser);
    subscribeToSource(second, sourceId);
    awaitFirstLoad(secondTab, sourceId, "second tab");
    assertThat(sessionRegistry.getDestinationSessions(eventDestination(sourceId)))
        .extracting(UserSession::getUserId)
        .containsExactly(USER_ID, USER_ID);

    // A live update after the second tab's first load: anything sent to the first tab before it,
    // such as a first load meant for the second tab, would arrive ahead of it.
    publishLiveUpdate(sourceId, OBJECT_ID);
    var next = awaitMessage(firstTab, "live update on the first tab");
    assertThat(next.getDestination()).isEqualTo(eventDestination(sourceId));
    assertThat(readMultiPayload(next)).containsExactly(objectPayload());
  }

  @Test
  void aSecondTabSubscribingGetsItsObjectGroupSnapshotWithoutSendingItToTheFirstTab()
      throws Exception {
    UUID sourceId = UUID.randomUUID();
    // Cached but not indexed: neither tab gets a first load, and a live update of it reaches both.
    redisTemplate
        .opsForValue()
        .set(eventGeoCacheKeyLayout.sourceKeys(sourceId).eventKey(OBJECT_ID), objectPayload());
    seedCurrentAccount(USER_ID, SESSION_GENERATION);
    seedActiveSourceAccess(sourceId, USER_ID);
    WebSocketHttpHeaders sameUser = sameUserHeaders();

    var firstTab = new RecordingBinaryWebSocketHandler();
    WebSocketSession first = fixture.connect(websocketUrl(), firstTab, sameUser);
    fixture.send(first, fixture.subscribe(sourceId));
    assertObjectGroupSnapshotFrame(awaitMessage(firstTab, "first tab snapshot"), sourceId);

    var secondTab = new RecordingBinaryWebSocketHandler();
    WebSocketSession second = fixture.connect(websocketUrl(), secondTab, sameUser);
    fixture.send(second, fixture.subscribe(sourceId));
    assertObjectGroupSnapshotFrame(awaitMessage(secondTab, "second tab snapshot"), sourceId);

    publishLiveUpdate(sourceId, OBJECT_ID);
    var next = awaitMessage(firstTab, "live update on the first tab");
    assertThat(next.getHeadersMap()).containsEntry(EVENT_TYPE, OBJECTS);
  }

  private WebSocketHttpHeaders sameUserHeaders() {
    String backingSessionId =
        persistSecurityContext(
            sessionRepository, principal(USER_ID, Instant.now()), BACKING_SESSION_LIFETIME);
    return sessionCookieHeaders(cookieSerializer, backingSessionId);
  }

  private void subscribeToSource(WebSocketSession session, UUID sourceId) throws Exception {
    fixture.send(session, fixture.subscribe(USER_MESSAGES));
    fixture.send(session, fixture.subscribe(sourceId));
  }

  private void awaitFirstLoad(
      RecordingBinaryWebSocketHandler tab, UUID sourceId, String description) throws Exception {
    assertReplayCommand(awaitMessage(tab, description + " first load start"), sourceId, "STARTING");
    var page = awaitMessage(tab, description + " first load page");
    assertThat(page.getDestination()).isEqualTo(eventDestination(sourceId));
    assertThat(readMultiPayload(page)).containsExactly(objectPayload());
    assertReplayCommand(
        awaitMessage(tab, description + " first load finish"), sourceId, "FINISHED");
  }

  private void seedCachedObject(UUID sourceId) {
    SourceKeys keys = eventGeoCacheKeyLayout.sourceKeys(sourceId);
    String eventKey = keys.eventKey(OBJECT_ID);
    stringRedisTemplate.opsForZSet().add(keys.updatedAtKey(), eventKey, 1);
    redisTemplate.opsForValue().set(eventKey, objectPayload());
  }

  private static byte[] objectPayload() {
    return OBJECT_ID.getBytes(StandardCharsets.UTF_8);
  }
}
