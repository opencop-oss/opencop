// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.gateway.byod;

import com.opencop.core.sdk.model.datasource.KafkaDataSource;

/** Best-effort observation of BYOD state after a startup reconciliation attempt. */
@FunctionalInterface
public interface ByodReconciliationObservation {

  /**
   * Observes the current source state after its reconciliation action has been attempted.
   *
   * <p>Implementations must isolate runtime observation failures so they cannot change the
   * reconciliation action's result or exception.
   */
  void observe(KafkaDataSource snapshot);
}
