// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection.task;

import java.util.Objects;
import java.util.UUID;

/**
 * A connection task checked against the host's limits and ready to store: its payload already
 * encoded, as the task table keeps it.
 *
 * @param integrationId the integration that dispatched it, whose handler of its kind runs it
 */
public record PreparedTask(
    UUID sourceId, UUID integrationId, String kind, String dedupeKey, String encodedPayload) {

  public PreparedTask {
    Objects.requireNonNull(sourceId, "sourceId");
    Objects.requireNonNull(integrationId, "integrationId");
    Objects.requireNonNull(kind, "kind");
    Objects.requireNonNull(dedupeKey, "dedupeKey");
    Objects.requireNonNull(encodedPayload, "encodedPayload");
  }
}
