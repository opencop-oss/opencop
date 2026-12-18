// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.db.task;

import tools.jackson.core.JacksonException;

/** A stored task payload that cannot be read as its kind's record. */
public final class UnreadableTaskPayloadException extends RuntimeException {

  UnreadableTaskPayloadException(Class<? extends Record> payloadType, JacksonException cause) {
    super(
        "payload cannot be read as a "
            + payloadType.getSimpleName()
            + ": "
            + cause.getOriginalMessage(),
        cause);
  }
}
