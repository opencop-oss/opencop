// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.usecase.reconciliation;

import com.opencop.core.sdk.model.nudge.SocketReconciliationNudge;

/** Which reconciliation nudges this instance reconciles early for. */
public interface ReconciliationNudges {

  /** Whether the nudge announces a change a reconcile could act on here. */
  boolean warrantsReconciliation(SocketReconciliationNudge nudge);
}
