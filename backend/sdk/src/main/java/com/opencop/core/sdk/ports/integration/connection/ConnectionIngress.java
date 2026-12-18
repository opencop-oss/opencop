// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection;

/** How a capability hands its connection's own ingress mapper a payload. */
@FunctionalInterface
public interface ConnectionIngress {

  /**
   * Publishes a payload as if the connection had received it, for its own ingress mapper. The host
   * stamps the connection as the message's source and key, whatever the payload holds.
   *
   * @throws IllegalStateException once the call the facility was lent for is over
   */
  void publish(byte[] payload);
}
