// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.spring.websocket;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentCaptor.captor;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.opencop.websocket.business.model.subscription.SubscriptionRevocation;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.io.IOException;
import java.util.Optional;
import java.util.UUID;
import opencop.core.proto.websocket.SocketProtos.SocketMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.SessionLimitExceededException;

class SessionSubscriptionRevokerTest {

  private static final String SESSION_ID = "session-1";
  private static final String DESTINATION =
      "/topic/queue/event/00000000-0000-4000-8000-000000000a01";

  private final WsSessionRegistry registry = mock(WsSessionRegistry.class);
  private final SessionExpiryKiller sessionExpiryKiller = mock(SessionExpiryKiller.class);
  private final SimpleMeterRegistry meterRegistry = new SimpleMeterRegistry();
  private final SessionSubscriptionRevoker revoker =
      new SessionSubscriptionRevoker(registry, sessionExpiryKiller, meterRegistry);

  private final UserSession session = mock(UserSession.class);
  private final WebSocketSession ws = mock(WebSocketSession.class);

  @BeforeEach
  void stubSession() {
    when(session.getUserId()).thenReturn(UUID.randomUUID());
    when(session.getWebsocketSession()).thenReturn(ws);
    when(ws.isOpen()).thenReturn(true);
    when(ws.getId()).thenReturn(SESSION_ID);
    when(registry.findSession(SESSION_ID)).thenReturn(Optional.of(session));
  }

  /** A failed delivery tells the client to subscribe again, in the admission nack's shape. */
  @Test
  void aFailedDeliveryEndsTheSubscriptionAndTellsTheClientItFailed() throws Exception {
    when(registry.revoke(DESTINATION, session)).thenReturn(true);

    var revoked = revoker.revoke(SESSION_ID, DESTINATION, SubscriptionRevocation.DELIVERY_FAILED);

    assertThat(revoked).isTrue();
    verify(registry).revoke(DESTINATION, session);
    var nack = sentFrame();
    assertThat(nack.getType()).isEqualTo(SocketMessage.Type.ERROR);
    assertThat(nack.getDestination()).isEmpty();
    assertThat(nack.getCompressed()).isFalse();
    assertThat(nack.getHeadersMap())
        .containsEntry("code", "SUBSCRIPTION_FAILED")
        .containsEntry("operation", "SUBSCRIBE")
        .containsEntry("rejected-destination", DESTINATION);
    assertThat(nack.getPayload().toStringUtf8()).isEqualTo("Subscription could not be served");
    assertThat(revocationCount(SubscriptionRevocation.DELIVERY_FAILED)).isEqualTo(1.0);
  }

  /**
   * A session fallen behind is told its subscription failed, as a failed delivery is, but counted
   * apart: a slow socket and a failed read call for different fixes.
   */
  @Test
  void aSessionFallenBehindIsToldItsSubscriptionFailedAndCountedApart() throws Exception {
    when(registry.revoke(DESTINATION, session)).thenReturn(true);

    revoker.revoke(session, DESTINATION, SubscriptionRevocation.SESSION_BEHIND);

    var nack = sentFrame();
    assertThat(nack.getHeadersMap()).containsEntry("code", "SUBSCRIPTION_FAILED");
    assertThat(nack.getPayload().toStringUtf8()).isEqualTo("Subscription could not be served");
    assertThat(revocationCount(SubscriptionRevocation.SESSION_BEHIND)).isEqualTo(1.0);
    assertThat(revocationCount(SubscriptionRevocation.DELIVERY_FAILED)).isZero();
  }

  @Test
  void aDeniedReauthorizationTellsTheClientItsAccessWasRevoked() throws Exception {
    when(registry.revoke(DESTINATION, session)).thenReturn(true);

    revoker.revoke(session, DESTINATION, SubscriptionRevocation.REAUTH_DENIED);

    var nack = sentFrame();
    assertThat(nack.getHeadersMap()).containsEntry("code", "SUBSCRIPTION_REVOKED");
    assertThat(nack.getPayload().toStringUtf8()).isEqualTo("Subscription access revoked");
    assertThat(revocationCount(SubscriptionRevocation.REAUTH_DENIED)).isEqualTo(1.0);
  }

  /** A session that already left the destination keeps whatever it subscribed to since. */
  @Test
  void aSessionNoLongerSubscribedIsLeftAloneAndNotTold() throws Exception {
    when(registry.revoke(DESTINATION, session)).thenReturn(false);

    var revoked = revoker.revoke(SESSION_ID, DESTINATION, SubscriptionRevocation.DELIVERY_FAILED);

    assertThat(revoked).isFalse();
    verify(ws, never()).sendMessage(any());
    assertThat(revocationCount(SubscriptionRevocation.DELIVERY_FAILED)).isZero();
  }

  @Test
  void anUnknownSessionIsNotRevoked() {
    when(registry.findSession("gone")).thenReturn(Optional.empty());

    var revoked = revoker.revoke("gone", DESTINATION, SubscriptionRevocation.DELIVERY_FAILED);

    assertThat(revoked).isFalse();
    verify(registry, never()).revoke(DESTINATION, session);
  }

  /** The revocation already happened; a socket that cannot take the frame is on its way out. */
  @Test
  void aFailedNoticeStillCountsAsRevoked() throws Exception {
    when(registry.revoke(DESTINATION, session)).thenReturn(true);
    doThrow(new IOException("broken pipe")).when(ws).sendMessage(any());

    var revoked = revoker.revoke(SESSION_ID, DESTINATION, SubscriptionRevocation.DELIVERY_FAILED);

    assertThat(revoked).isTrue();
    assertThat(revocationCount(SubscriptionRevocation.DELIVERY_FAILED)).isEqualTo(1.0);
    verify(sessionExpiryKiller, never()).closeAndCleanup(any(), any());
  }

  /**
   * A socket whose notice breaches the send limits is closed: its decorator would drop every later
   * frame without a word, while the client's heartbeats keep the session open.
   */
  @Test
  void aNoticeThatBreachesTheSendLimitsClosesTheSession() throws Exception {
    when(registry.revoke(DESTINATION, session)).thenReturn(true);
    doThrow(new SessionLimitExceededException("send time", CloseStatus.SESSION_NOT_RELIABLE))
        .when(ws)
        .sendMessage(any());

    var revoked = revoker.revoke(SESSION_ID, DESTINATION, SubscriptionRevocation.DELIVERY_FAILED);

    assertThat(revoked).isTrue();
    verify(sessionExpiryKiller).closeAndCleanup(session, CloseStatus.SESSION_NOT_RELIABLE);
  }

  @Test
  void aClosedSocketIsRevokedWithoutANotice() throws Exception {
    when(registry.revoke(DESTINATION, session)).thenReturn(true);
    when(ws.isOpen()).thenReturn(false);

    var revoked = revoker.revoke(SESSION_ID, DESTINATION, SubscriptionRevocation.DELIVERY_FAILED);

    assertThat(revoked).isTrue();
    verify(ws, never()).sendMessage(any());
  }

  private SocketMessage sentFrame() throws Exception {
    ArgumentCaptor<BinaryMessage> sent = captor();
    verify(ws).sendMessage(sent.capture());
    return SocketMessage.parseFrom(sent.getValue().getPayload());
  }

  private double revocationCount(SubscriptionRevocation revocation) {
    var counter =
        meterRegistry
            .find(SessionSubscriptionRevoker.REVOCATIONS_METRIC)
            .tag("reason", revocation.name())
            .counter();
    return counter == null ? 0.0 : counter.count();
  }
}
