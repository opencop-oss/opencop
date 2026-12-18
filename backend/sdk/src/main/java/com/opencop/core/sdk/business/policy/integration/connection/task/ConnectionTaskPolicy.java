// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.policy.integration.connection.task;

import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

/** What a connection task may be: the host stores its payload with it. */
public final class ConnectionTaskPolicy {

  private ConnectionTaskPolicy() {}

  /**
   * The integration that runs the tasks a mapper asks for: its own. Only an integration runs tasks,
   * so a mapper of none asking for one is a bug in it.
   *
   * @param mapperIntegrationId the mapper's integration, or null for a mapper authored as data
   * @throws IllegalArgumentException when the mapper belongs to no integration
   */
  public static UUID requireRunner(UUID mapperIntegrationId) {
    if (mapperIntegrationId == null) {
      throw new IllegalArgumentException("A mapper of no integration asked for connection tasks");
    }
    return mapperIntegrationId;
  }

  /**
   * A payload the host stores: within the host's limit once encoded. A payload over it is a bug in
   * the integration dispatching it. The kind and dedupe key are checked as the kind is declared and
   * computes the key.
   *
   * @param encodedPayload the payload, encoded as it is stored
   * @throws IllegalArgumentException when the payload is over the limit
   */
  public static void requireStorable(String encodedPayload) {
    if (encodedPayload.getBytes(StandardCharsets.UTF_8).length
        > ConnectionTasks.MAX_PAYLOAD_BYTES) {
      throw new IllegalArgumentException(
          "A task payload must be at most " + ConnectionTasks.MAX_PAYLOAD_BYTES + " bytes");
    }
  }
}
