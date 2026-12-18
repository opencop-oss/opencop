// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.leadership;

/**
 * Decides whether this process is the leader of its role.
 *
 * <p>Contract consumers rely on:
 *
 * <ul>
 *   <li>One coordinator per process for one role.
 *   <li>{@link #isLeader()} is a lock-free read that reflects a revoke the instant it happens, so
 *       recurring leader-only work checks it on every tick.
 *   <li>{@link #isLeading(int)} reads state and term as one observation. Reading {@link #state()}
 *       or {@link #isLeader()} and then {@link #term()} separately can mix two terms.
 *   <li>Registering a listener while {@link LeadershipState#LEADING} replays the current grant to
 *       the new listener only; nothing is replayed in other states.
 *   <li>A grant is followed by a revoke when leadership ends. The {@code SHUTDOWN} revoke is
 *       best-effort: shutdown waits a bounded time for it, so a listener still busy in an earlier
 *       callback, or a delivery still queued when the events thread stops, can miss it.
 *   <li>Leadership never gates serving and is not a health signal.
 *   <li>Leadership is not a fence: a revoked process may finish an already-started call after a new
 *       leader begins, so leader-only work must be idempotent.
 * </ul>
 */
public interface LeadershipCoordinator {

  LeadershipRole role();

  LeadershipState state();

  /** Lock-free; true only while {@link LeadershipState#LEADING}. */
  default boolean isLeader() {
    return state() == LeadershipState.LEADING;
  }

  /** This process's leadership-term counter; 0 before the first grant. */
  int term();

  /**
   * Whether this process leads in exactly {@code term}, observed together: false once that term was
   * revoked, even when a newer grant already followed. Use it to admit work that belongs to one
   * term, such as work a grant callback claimed or a pass tagged with the term it started in. A
   * revoke can follow at once, so it admits work and does not fence it.
   */
  boolean isLeading(int term);

  /**
   * Registers a listener; replays the current grant to it when already leading. The replay is
   * asynchronous: static-mode startup waits only for listeners registered before the coordinator
   * starts, and a replay's failure is only logged.
   */
  void addListener(LeadershipListener listener);
}
