// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.config;

import java.util.concurrent.atomic.AtomicReference;

/** Coordinates Core startup work that can otherwise race assignment reconciliation. */
public class DataSourceStartupCoordinator {

  public enum AutoStartStatus {
    PENDING,
    RUNNING,
    SKIPPED,
    COMPLETED,
    FAILED,
    /**
     * Leadership ended while auto-start was capturing active Connect registrations or waiting for
     * Connect workers, so it published nothing. Resolved like FAILED and never retried by this
     * process: a Core that has not yet attempted its boot work runs its own auto-start when it
     * leads, and the assignment reconciler repairs drift.
     */
    ABORTED,
    /** At least one socket attempt succeeded and at least one failed; periodic repair may run. */
    PARTIAL
  }

  private final AtomicReference<AutoStartStatus> autoStartStatus =
      new AtomicReference<>(AutoStartStatus.PENDING);

  public void autoStartStarted() {
    autoStartStatus.set(AutoStartStatus.RUNNING);
  }

  public void autoStartSkipped() {
    autoStartStatus.set(AutoStartStatus.SKIPPED);
  }

  public void autoStartCompleted() {
    autoStartStatus.set(AutoStartStatus.COMPLETED);
  }

  public void autoStartPartial() {
    autoStartStatus.set(AutoStartStatus.PARTIAL);
  }

  public void autoStartFailed() {
    autoStartStatus.set(AutoStartStatus.FAILED);
  }

  public void autoStartAborted() {
    autoStartStatus.set(AutoStartStatus.ABORTED);
  }

  public AutoStartStatus autoStartStatus() {
    return autoStartStatus.get();
  }

  public boolean isAutoStartResolved() {
    return switch (autoStartStatus.get()) {
      case SKIPPED, COMPLETED, PARTIAL, FAILED, ABORTED -> true;
      case PENDING, RUNNING -> false;
    };
  }
}
