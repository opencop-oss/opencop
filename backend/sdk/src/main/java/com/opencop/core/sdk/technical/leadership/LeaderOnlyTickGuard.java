// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

import java.util.Objects;
import java.util.concurrent.atomic.AtomicReference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Admits a tick of recurring leader-only work only while this process leads its role, and logs once
 * when ticks start being skipped and once when they resume, never on every tick.
 *
 * <p>For work that only needs a per-tick check. Work that must also be stopped mid-run by a revoke
 * registers a {@link LeadershipListener} and pairs its check with that registration under one lock
 * instead.
 */
public final class LeaderOnlyTickGuard {

  private static final Logger log = LoggerFactory.getLogger(LeaderOnlyTickGuard.class);

  private final LeadershipCoordinator leadership;
  private final String work;
  // Starts ADMITTED so the first admitted tick logs nothing: the scheduler's start line already
  // says the work is scheduled.
  private final AtomicReference<Admission> lastAdmission =
      new AtomicReference<>(Admission.ADMITTED);

  /**
   * @param work the work's name in the logs, for example {@code "runtime observation cleanup"}
   */
  public LeaderOnlyTickGuard(LeadershipCoordinator leadership, String work) {
    this.leadership = Objects.requireNonNull(leadership, "leadership");
    this.work = Objects.requireNonNull(work, "work");
  }

  /** True when this tick may run; safe to call from any thread. */
  public boolean admitTick() {
    var admission = leadership.isLeader() ? Admission.ADMITTED : Admission.SKIPPED;
    if (lastAdmission.getAndSet(admission) != admission) {
      // A switch expression, so a new Admission constant fails the build here.
      var transition =
          switch (admission) {
            case SKIPPED ->
                "Skipping {} while this {} instance is not the leader (leadership {}, term {})";
            case ADMITTED -> "Resuming {}: this {} instance is the leader (leadership {}, term {})";
          };
      log.info(transition, work, leadership.role().name(), leadership.state(), leadership.term());
    }
    return admission == Admission.ADMITTED;
  }

  private enum Admission {
    /** The previous tick was admitted; transition logging does not represent live leadership. */
    ADMITTED,
    /** The previous tick was skipped; transition logging does not represent live leadership. */
    SKIPPED
  }
}
