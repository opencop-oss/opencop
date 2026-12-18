// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.livemap;

import com.opencop.processor.ports.gateway.livemap.OrphanedObjectReader;
import java.time.Clock;
import java.util.Objects;

/**
 * Takes off the live map the objects a source's records asked to hide that their batch left
 * orphaned. Each raw batch does so through its own {@link OrphanHideBatch}, fed in the batch's
 * order.
 */
public class OrphanHider {

  private final OrphanedObjectReader orphans;
  private final Clock clock;

  public OrphanHider(OrphanedObjectReader orphans, Clock clock) {
    this.orphans = Objects.requireNonNull(orphans, "orphans");
    this.clock = Objects.requireNonNull(clock, "clock");
  }

  /** What one raw batch maps and asks to hide, fed in the batch's order. */
  public OrphanHideBatch newBatch() {
    return new OrphanHideBatch(orphans, clock);
  }
}
