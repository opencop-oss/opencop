// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.model.task;

import java.util.Objects;
import java.util.UUID;

/**
 * A connection task this instance claimed to run.
 *
 * @param encodedPayload the payload as the task table keeps it, read as its kind's record only once
 *     the handler of the kind is known
 * @param attempt which attempt the claim is, from 1; a claim of a task whose claim ran out counts a
 *     new one
 */
public record ClaimedConnectionTask(
    UUID id, UUID sourceId, String kind, String encodedPayload, int attempt) {

  public ClaimedConnectionTask {
    Objects.requireNonNull(id, "id");
    Objects.requireNonNull(sourceId, "sourceId");
    Objects.requireNonNull(kind, "kind");
    Objects.requireNonNull(encodedPayload, "encodedPayload");
  }
}
