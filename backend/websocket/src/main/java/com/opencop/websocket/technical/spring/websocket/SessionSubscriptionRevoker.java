// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.spring.websocket;

import com.opencop.websocket.business.model.subscription.SubscriptionRevocation;
import com.opencop.websocket.ports.gateway.websocket.SubscriptionRevoker;
import io.micrometer.core.instrument.MeterRegistry;
import java.io.IOException;
import java.util.Objects;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.socket.handler.SessionLimitExceededException;

/**
 * Removes a session from a destination in the registry and sends its client an ERROR frame, of the
 * shape admission rejections use, naming the destination and the revocation's code. Any feature
 * that ends subscriptions on the server's initiative goes through it, so clients handle one
 * contract.
 */
public class SessionSubscriptionRevoker implements SubscriptionRevoker {

  static final String REVOCATIONS_METRIC = "opencop.websocket.subscriptions.revoked";
  private static final String REASON_TAG = "reason";

  private static final Logger log = LoggerFactory.getLogger(SessionSubscriptionRevoker.class);

  private final WsSessionRegistry registry;
  private final SessionExpiryKiller sessionExpiryKiller;
  private final MeterRegistry meterRegistry;

  public SessionSubscriptionRevoker(
      WsSessionRegistry registry,
      SessionExpiryKiller sessionExpiryKiller,
      MeterRegistry meterRegistry) {
    this.registry = Objects.requireNonNull(registry, "registry");
    this.sessionExpiryKiller = Objects.requireNonNull(sessionExpiryKiller, "sessionExpiryKiller");
    this.meterRegistry = Objects.requireNonNull(meterRegistry, "meterRegistry");
  }

  @Override
  public boolean revoke(String sessionId, String destination, SubscriptionRevocation revocation) {
    return registry
        .findSession(sessionId)
        .map(session -> revoke(session, destination, revocation))
        .orElse(false);
  }

  /**
   * Ends the session's subscription to the destination. Returns whether the session was subscribed
   * to it; a session that was not is left alone, and its client is not told.
   */
  public boolean revoke(
      UserSession session, String destination, SubscriptionRevocation revocation) {
    if (!registry.revoke(destination, session)) {
      return false;
    }
    meterRegistry.counter(REVOCATIONS_METRIC, REASON_TAG, revocation.name()).increment();
    log.warn(
        "Revoked subscription of user {} to {}: {}",
        session.getUserId(),
        destination,
        description(revocation));
    notifyRevoked(session, destination, revocation);
    return true;
  }

  // A notice that breaches the send limits closes the session: its decorator would otherwise
  // drop every later frame without a word, while the client's heartbeats keep it open. Other send
  // failures are only logged: the revocation itself already happened, and a socket that cannot
  // receive frames is on its way out of the lifecycle machinery anyway.
  private void notifyRevoked(
      UserSession session, String destination, SubscriptionRevocation revocation) {
    var ws = session.getWebsocketSession();
    if (ws == null || !ws.isOpen()) {
      return;
    }
    try {
      ws.sendMessage(UserErrorFrames.errorFrame(code(revocation), destination, reason(revocation)));
    } catch (SessionLimitExceededException exception) {
      log.warn(
          "Session {} exceeded its send limits when told of its revocation from {}; closing it",
          ws.getId(),
          destination);
      sessionExpiryKiller.closeAndCleanup(session, exception.getStatus());
    } catch (IOException exception) {
      log.warn(
          "Failed to notify session {} of revocation from {}: {}",
          ws.getId(),
          destination,
          exception.toString());
    }
  }

  /** The ERROR frame's {@code code} header: the client's cue whether to subscribe again. */
  private static String code(SubscriptionRevocation revocation) {
    return switch (revocation) {
      case REAUTH_DENIED -> "SUBSCRIPTION_REVOKED";
      case DELIVERY_FAILED, SESSION_BEHIND -> "SUBSCRIPTION_FAILED";
    };
  }

  /** The ERROR frame's fixed, generic payload. */
  private static String reason(SubscriptionRevocation revocation) {
    return switch (revocation) {
      case REAUTH_DENIED -> "Subscription access revoked";
      case DELIVERY_FAILED, SESSION_BEHIND -> "Subscription could not be served";
    };
  }

  private static String description(SubscriptionRevocation revocation) {
    return switch (revocation) {
      case REAUTH_DENIED -> "no longer authorized";
      case DELIVERY_FAILED -> "what it starts with could not be sent";
      case SESSION_BEHIND -> "its lane fell too far behind";
    };
  }
}
