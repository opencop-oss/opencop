// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.broker.kafka;

import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopMessageType;

/**
 * How large one of the host's records about a source may be on the raw topic. Connect refuses any
 * of its records above it, and Core the Group Change reports it publishes, before they are sent,
 * rather than leaving that to the broker.
 */
public final class HostRecordLimits {

  /** The producer's and the broker's default limit on one record. */
  private static final int RECORD_LIMIT_BYTES = 1_024 * 1_024;

  /** Room left under the record limit for the record's key and headers. */
  private static final int RECORD_HEADROOM_BYTES = 16 * 1_024;

  /** The largest body one record carries. */
  public static final int MAX_BODY_BYTES = RECORD_LIMIT_BYTES - RECORD_HEADROOM_BYTES;

  private HostRecordLimits() {}

  /**
   * Refuses a record's body larger than one record carries, so a record the broker would refuse is
   * never sent.
   *
   * @param type the record's type, which the refusal names
   * @param body the record's body, as it is sent
   * @throws IllegalArgumentException when the body is larger than {@link #MAX_BODY_BYTES}
   */
  public static void requireCarried(OpencopMessageType type, byte[] body) {
    if (body.length > MAX_BODY_BYTES) {
      throw new IllegalArgumentException(
          "A %s record of %d bytes is larger than the %d bytes one record carries"
              .formatted(type.value(), body.length, MAX_BODY_BYTES));
    }
  }
}
