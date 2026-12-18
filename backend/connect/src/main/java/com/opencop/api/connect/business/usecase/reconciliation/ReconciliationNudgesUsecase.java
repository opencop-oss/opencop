// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.usecase.reconciliation;

import com.opencop.api.connect.ports.usecase.reconciliation.ReconciliationNudges;
import com.opencop.core.sdk.model.nudge.SocketReconciliationNudge;
import java.util.Set;

/**
 * Reconciles early for every change but one to records no on-connect action reads: a reconcile
 * reads a connection's records only for the extensions its actions read, so such a change cannot
 * alter what runs here.
 */
public final class ReconciliationNudgesUsecase implements ReconciliationNudges {

  private final Set<String> extensionsReadByActions;

  /**
   * @param extensionsReadByActions the extensions whose records some on-connect action reads
   */
  public ReconciliationNudgesUsecase(Set<String> extensionsReadByActions) {
    this.extensionsReadByActions = Set.copyOf(extensionsReadByActions);
  }

  @Override
  public boolean warrantsReconciliation(SocketReconciliationNudge nudge) {
    return !isRecordsChange(nudge) || isReadByActions(nudge.extensionId());
  }

  private static boolean isRecordsChange(SocketReconciliationNudge nudge) {
    return nudge.extensionId() != null;
  }

  private boolean isReadByActions(String extensionId) {
    return extensionsReadByActions.contains(extensionId);
  }
}
