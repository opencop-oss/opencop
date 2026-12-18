// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.concurrent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

class OrderedLaneTest {

  private static final String KEY = "session-1";
  private static final String OTHER_KEY = "session-2";
  // Room enough for every test's tasks under one key, but the bound's own.
  private static final int MAX_TASKS_PER_KEY = 1_000;
  private static final int SMALL_BOUND = 2;

  /** A pool that runs nothing until the test does, so the lane's hand-offs can be stepped. */
  private final List<Runnable> pool = new ArrayList<>();

  private final List<String> ran = new ArrayList<>();
  private final OrderedLane lane = new OrderedLane(pool::add, MAX_TASKS_PER_KEY);

  private final Logger laneLog = (Logger) LoggerFactory.getLogger(OrderedLane.class);
  private final ListAppender<ILoggingEvent> logged = new ListAppender<>();

  @BeforeEach
  void captureTheLanesLog() {
    logged.start();
    laneLog.addAppender(logged);
  }

  @AfterEach
  void releaseTheLanesLog() {
    laneLog.detachAppender(logged);
    logged.stop();
  }

  @Test
  void tasksUnderOneKeyRunOneAtATimeInTheOrderTheyWereSubmitted() {
    lane.submit(KEY, () -> ran.add("first"));
    lane.submit(KEY, () -> ran.add("second"));

    assertThat(pool).hasSize(1);
    runNextPoolTask();
    assertThat(ran).containsExactly("first");
    assertThat(pool).hasSize(1);
    runNextPoolTask();
    assertThat(ran).containsExactly("first", "second");
    assertThat(pool).isEmpty();
  }

  @Test
  void tasksUnderDifferentKeysRunAlongside() {
    lane.submit(KEY, () -> ran.add("first"));
    lane.submit(OTHER_KEY, () -> ran.add("other"));

    assertThat(pool).hasSize(2);
  }

  @Test
  void aFailedTaskIsContainedAndTheKeysNextTaskStillRuns() {
    lane.submit(
        KEY,
        () -> {
          throw new IllegalStateException("database down");
        });
    lane.submit(KEY, () -> ran.add("next"));

    assertThatCode(this::runNextPoolTask).doesNotThrowAnyException();
    runNextPoolTask();

    assertThat(ran).containsExactly("next");
    assertThat(warnings()).singleElement().asString().contains(KEY);
  }

  /** An Error still reaches the pool's thread, but must not leave its key stuck behind it. */
  @Test
  void aTaskThatThrowsAnErrorStillLetsTheKeysNextTaskRun() {
    lane.submit(
        KEY,
        () -> {
          throw new StackOverflowError();
        });
    lane.submit(KEY, () -> ran.add("next"));

    assertThatThrownBy(this::runNextPoolTask).isInstanceOf(StackOverflowError.class);
    runNextPoolTask();

    assertThat(ran).containsExactly("next");
  }

  @Test
  void aKeyWhoseTasksAllRanStartsAgainOnItsNextTask() {
    lane.submit(KEY, () -> ran.add("first"));
    runNextPoolTask();

    lane.submit(KEY, () -> ran.add("later"));

    assertThat(pool).hasSize(1);
    runNextPoolTask();
    assertThat(ran).containsExactly("first", "later");
  }

  @Test
  void aTaskRefusedWhileThePoolShutsDownIsDroppedWithoutFailingTheSubmitter() {
    var refusing = new RefusingPool();
    var shuttingDown = new OrderedLane(refusing, MAX_TASKS_PER_KEY);

    assertThatCode(() -> shuttingDown.submit(KEY, () -> ran.add("refused")))
        .doesNotThrowAnyException();
    assertThat(warnings()).singleElement().asString().contains(KEY);

    refusing.accepting = true;
    shuttingDown.submit(KEY, () -> ran.add("accepted"));
    refusing.runAll();
    assertThat(ran).containsExactly("accepted");
  }

  /** A key past its bound refuses tasks, and only that key: the others keep taking theirs. */
  @Test
  void aFullKeyRefusesTasksWhileOtherKeysTakeTheirs() {
    var bounded = new OrderedLane(pool::add, SMALL_BOUND);

    assertThat(bounded.submit(KEY, () -> ran.add("first"))).isTrue();
    assertThat(bounded.submit(KEY, () -> ran.add("second"))).isTrue();
    assertThat(bounded.submit(KEY, () -> ran.add("refused"))).isFalse();
    assertThat(bounded.submit(OTHER_KEY, () -> ran.add("other"))).isTrue();

    while (!pool.isEmpty()) {
      runNextPoolTask();
    }
    assertThat(ran).containsExactlyInAnyOrder("first", "second", "other");
    assertThat(ran).containsSubsequence("first", "second");
  }

  /** The running task counts toward the bound until it has run, then frees its place. */
  @Test
  void aFullKeyTakesTasksAgainOnceItsHeadHasRun() {
    var bounded = new OrderedLane(pool::add, SMALL_BOUND);
    bounded.submit(KEY, () -> ran.add("first"));
    bounded.submit(KEY, () -> ran.add("second"));

    runNextPoolTask();

    assertThat(bounded.submit(KEY, () -> ran.add("third"))).isTrue();
    while (!pool.isEmpty()) {
      runNextPoolTask();
    }
    assertThat(ran).containsExactly("first", "second", "third");
  }

  /**
   * A key whose task blocks holds up only itself: another key's tasks run meanwhile on threads of
   * their own.
   */
  @Test
  void aBlockedKeyDoesNotHoldUpAnotherOnVirtualThreads() throws InterruptedException {
    var executor = Executors.newVirtualThreadPerTaskExecutor();
    try {
      var virtualLane = new OrderedLane(executor, MAX_TASKS_PER_KEY);
      var release = new CountDownLatch(1);
      var otherRan = new CountDownLatch(1);

      virtualLane.submit(
          KEY,
          () -> {
            try {
              release.await();
            } catch (InterruptedException e) {
              Thread.currentThread().interrupt();
            }
          });
      virtualLane.submit(OTHER_KEY, otherRan::countDown);

      assertThat(otherRan.await(5, TimeUnit.SECONDS)).isTrue();
      release.countDown();
    } finally {
      executor.shutdownNow();
    }
  }

  @Test
  void tasksUnderOneKeyNeverOverlapOnARealPool() throws InterruptedException {
    var executor = Executors.newFixedThreadPool(4);
    try {
      var realLane = new OrderedLane(executor, MAX_TASKS_PER_KEY);
      var running = new AtomicInteger();
      var overlaps = new AtomicInteger();
      var order = new CopyOnWriteArrayList<Integer>();
      int tasks = 500;
      var done = new CountDownLatch(tasks);

      for (int i = 0; i < tasks; i++) {
        int index = i;
        realLane.submit(
            KEY,
            () -> {
              if (running.incrementAndGet() > 1) {
                overlaps.incrementAndGet();
              }
              order.add(index);
              running.decrementAndGet();
              done.countDown();
            });
      }

      assertThat(done.await(10, TimeUnit.SECONDS)).isTrue();
      assertThat(overlaps).hasValue(0);
      assertThat(order).isSorted().hasSize(tasks);
    } finally {
      executor.shutdownNow();
    }
  }

  private List<String> warnings() {
    return logged.list.stream()
        .filter(event -> event.getLevel() == Level.WARN)
        .map(ILoggingEvent::getFormattedMessage)
        .toList();
  }

  private void runNextPoolTask() {
    pool.removeFirst().run();
  }

  /** Refuses tasks, as a shutting-down pool does, until told to accept them. */
  private static final class RefusingPool implements Executor {

    private final List<Runnable> accepted = new ArrayList<>();
    private boolean accepting;

    @Override
    public void execute(Runnable task) {
      if (!accepting) {
        throw new RejectedExecutionException("shutting down");
      }
      accepted.add(task);
    }

    void runAll() {
      while (!accepted.isEmpty()) {
        accepted.removeFirst().run();
      }
    }
  }
}
