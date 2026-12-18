// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.concurrent;

import java.util.ArrayDeque;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Runs tasks submitted under the same key one at a time, in the order they were submitted, while
 * tasks under other keys run alongside. For work on one key that must not interleave, and must not
 * wait on another key's.
 *
 * <p>Keys share no lock: each key's tasks are guarded on their own, so a key with many tasks, or a
 * slow one, holds up only that key. A key holds at most a bounded number of tasks, the running one
 * included; past it, a task is refused and its submitter decides what that means. A key leaves the
 * lane once its last task has run, so an idle key costs nothing.
 *
 * <p>Keys are compared with {@code equals}. A failed task is logged and its key's next task still
 * runs. Submitting never blocks or throws.
 */
public class OrderedLane {

  private static final Logger log = LoggerFactory.getLogger(OrderedLane.class);

  private final Executor executor;
  private final int maxTasksPerKey;

  /**
   * Each key with work, and its tasks in order. The head is the task running or handed to the
   * executor. A key's tasks are only read and changed inside {@code compute} on that key, which
   * locks that key alone.
   */
  private final ConcurrentHashMap<Object, ArrayDeque<Runnable>> tasksByKey =
      new ConcurrentHashMap<>();

  /**
   * @param executor runs each task handed to it, one key's at a time; a virtual thread per task
   *     gives each key its own thread while it has work
   * @param maxTasksPerKey how many tasks a key may hold, the running one included
   */
  public OrderedLane(Executor executor, int maxTasksPerKey) {
    if (maxTasksPerKey < 1) {
      throw new IllegalArgumentException("maxTasksPerKey must be at least 1");
    }
    this.executor = executor;
    this.maxTasksPerKey = maxTasksPerKey;
  }

  /**
   * Runs the task after every task submitted earlier under the same key. Returns {@code false},
   * without running it, when the key already holds as many tasks as it may.
   */
  public boolean submit(Object key, Runnable task) {
    var submission = new Submission();
    tasksByKey.compute(
        key,
        (_, tasks) -> {
          var queue = tasks == null ? new ArrayDeque<Runnable>() : tasks;
          if (queue.size() >= maxTasksPerKey) {
            return queue;
          }
          queue.add(task);
          submission.accepted = true;
          submission.idle = queue.size() == 1;
          return queue;
        });
    if (submission.idle) {
      handToExecutor(key);
    }
    return submission.accepted;
  }

  private void handToExecutor(Object key) {
    try {
      executor.execute(() -> runHead(key));
    } catch (RejectedExecutionException _) {
      var dropped = tasksByKey.remove(key);
      log.warn(
          "Ordered lane refused {} task(s) for key {}: its executor is shutting down",
          dropped == null ? 0 : dropped.size(),
          key);
    }
  }

  private void runHead(Object key) {
    var head = new Runnable[1];
    tasksByKey.computeIfPresent(
        key,
        (_, tasks) -> {
          head[0] = tasks.peek();
          return tasks;
        });
    try {
      head[0].run();
    } catch (RuntimeException e) {
      log.warn("Ordered lane task for key {} failed; the key's next task still runs", key, e);
    } finally {
      // Also after an Error, which then reaches the executor's thread: the key must not stay stuck.
      runNext(key);
    }
  }

  private void runNext(Object key) {
    var more = new boolean[1];
    tasksByKey.computeIfPresent(
        key,
        (_, tasks) -> {
          tasks.remove();
          more[0] = !tasks.isEmpty();
          return more[0] ? tasks : null;
        });
    if (more[0]) {
      handToExecutor(key);
    }
  }

  /** What {@link #submit} decided inside its key's update. */
  private static final class Submission {
    private boolean accepted;
    private boolean idle;
  }
}
