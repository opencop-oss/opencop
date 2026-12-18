// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.behavior.task;

import java.util.Objects;

/**
 * Work an integration asks the Connect instance running a connection to do, as a connection task of
 * that integration: a kind the integration declares, and a payload of that kind. An extension's
 * operation dispatches it through its context's tasks; an ingress mapper reports it with its
 * result, and the host stores it once the record is mapped.
 */
public record ConnectionTaskRequest(TaskKind<?> kind, Record payload) {

  /**
   * @throws IllegalArgumentException when the payload is not of the kind, or names its work by a
   *     key the host cannot store
   */
  public ConnectionTaskRequest {
    Objects.requireNonNull(kind, "kind");
    Objects.requireNonNull(payload, "payload");
    // Computing the key checks it, so work the host cannot store is refused where it is asked for.
    kind.dedupeKey(payload);
  }

  public static <P extends Record> ConnectionTaskRequest of(TaskKind<P> kind, P payload) {
    return new ConnectionTaskRequest(kind, payload);
  }

  /** The work the payload asks for, as its kind names it. */
  public String dedupeKey() {
    return kind.dedupeKey(payload);
  }
}
