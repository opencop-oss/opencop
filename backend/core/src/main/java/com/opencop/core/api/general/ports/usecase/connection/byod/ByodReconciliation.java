// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.usecase.connection.byod;

/**
 * Reconciles BYOD (Kafka) data sources with the broker: re-publishes the enabled ones and
 * re-removes the write ACLs of the disabled ones.
 */
public interface ByodReconciliation {

  void reconcile();
}
