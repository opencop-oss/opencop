// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.integration.benchmark;

import java.time.Duration;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.stream.Collectors;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.admin.ConsumerGroupDescription;
import org.apache.kafka.clients.admin.OffsetSpec;
import org.apache.kafka.common.GroupState;
import org.apache.kafka.common.TopicPartition;

/**
 * Follows each processor stage through its consumer group's committed offsets, so the benchmark
 * observes the running application from outside without instrumenting it.
 *
 * <p>A stage is drained when every stage feeding it is drained and its group has committed up to
 * the end of its input topic.
 */
final class PipelineProgress {

  private static final Duration POLL_INTERVAL = Duration.ofMillis(50);

  private final Admin admin;
  private final List<Stage> stages;

  PipelineProgress(Admin admin, List<Stage> stages) {
    this.admin = admin;
    this.stages = List.copyOf(stages);
  }

  void awaitStableGroups(Duration timeout) throws InterruptedException, ExecutionException {
    var deadline = System.nanoTime() + timeout.toNanos();
    var groupIds = stages.stream().map(Stage::groupId).distinct().toList();
    while (System.nanoTime() < deadline) {
      var descriptions = admin.describeConsumerGroups(groupIds).all().get();
      if (descriptions.values().stream().allMatch(PipelineProgress::isStableWithMembers)) {
        return;
      }
      Thread.sleep(POLL_INTERVAL);
    }
    throw new IllegalStateException("Consumer groups did not stabilise within " + timeout);
  }

  /** Committed position of every stage; take it before publishing a backlog. */
  Map<Stage, Long> positions() throws ExecutionException, InterruptedException {
    var positions = new LinkedHashMap<Stage, Long>();
    for (var stage : stages) {
      positions.put(stage, totalCommitted(stage));
    }
    return positions;
  }

  /**
   * Waits until every stage the backlog published at {@code startNanos} reaches has drained it, and
   * returns, per such stage, when it first moved past {@code before} and when it drained, both
   * measured from {@code startNanos}. A stage the backlog never reaches never moves, so it must not
   * be among {@code reached}.
   */
  Map<Stage, StageTiming> awaitDrained(
      Map<Stage, Long> before, long startNanos, Duration timeout, List<Stage> reached)
      throws ExecutionException, InterruptedException {
    var firstProgress = new LinkedHashMap<Stage, Duration>();
    var timings = new LinkedHashMap<Stage, StageTiming>();
    var deadline = startNanos + timeout.toNanos();
    while (timings.size() < reached.size()) {
      if (System.nanoTime() > deadline) {
        throw new IllegalStateException(
            "Pipeline did not drain within " + timeout + "; drained: " + timings.keySet());
      }
      for (var stage : reached) {
        if (timings.containsKey(stage)) {
          continue;
        }
        if (!firstProgress.containsKey(stage) && totalCommitted(stage) > before.get(stage)) {
          firstProgress.put(stage, since(startNanos));
        }
        if (firstProgress.containsKey(stage)
            && upstreamDrained(stage, timings)
            && caughtUp(stage)) {
          timings.put(stage, new StageTiming(firstProgress.get(stage), since(startNanos)));
        }
      }
      Thread.sleep(POLL_INTERVAL);
    }
    return timings;
  }

  private static Duration since(long startNanos) {
    return Duration.ofNanos(System.nanoTime() - startNanos);
  }

  private long totalCommitted(Stage stage) throws ExecutionException, InterruptedException {
    return committed(stage).values().stream().mapToLong(Long::longValue).sum();
  }

  private boolean upstreamDrained(Stage stage, Map<Stage, StageTiming> timings) {
    return stage.upstream().stream().allMatch(timings::containsKey);
  }

  private boolean caughtUp(Stage stage) throws ExecutionException, InterruptedException {
    var committed = committed(stage);
    var ends = endOffsets(stage.topic());
    return ends.entrySet().stream()
        .allMatch(end -> committed.getOrDefault(end.getKey(), 0L) >= end.getValue());
  }

  private Map<TopicPartition, Long> committed(Stage stage)
      throws ExecutionException, InterruptedException {
    return admin
        .listConsumerGroupOffsets(stage.groupId())
        .partitionsToOffsetAndMetadata()
        .get()
        .entrySet()
        .stream()
        .filter(entry -> entry.getKey().topic().equals(stage.topic()))
        .filter(entry -> entry.getValue() != null)
        .collect(Collectors.toMap(Map.Entry::getKey, entry -> entry.getValue().offset()));
  }

  /** How many records were ever published to the topic, over all its partitions. */
  long published(String topic) throws ExecutionException, InterruptedException {
    return endOffsets(topic).values().stream().mapToLong(Long::longValue).sum();
  }

  private Map<TopicPartition, Long> endOffsets(String topic)
      throws ExecutionException, InterruptedException {
    var partitions = admin.describeTopics(List.of(topic)).allTopicNames().get().get(topic);
    var request = new HashMap<TopicPartition, OffsetSpec>();
    partitions
        .partitions()
        .forEach(
            partition ->
                request.put(new TopicPartition(topic, partition.partition()), OffsetSpec.latest()));
    var ends = new HashMap<TopicPartition, Long>();
    admin
        .listOffsets(request)
        .all()
        .get()
        .forEach((partition, info) -> ends.put(partition, info.offset()));
    return ends;
  }

  private static boolean isStableWithMembers(ConsumerGroupDescription description) {
    return description.groupState() == GroupState.STABLE && !description.members().isEmpty();
  }

  /**
   * When a stage first committed past its starting position and when it drained, both measured from
   * the start of publishing. The gap between them is the time the stage itself spent working.
   */
  record StageTiming(Duration firstProgressAfter, Duration drainedAfter) {

    Duration busy() {
      return drainedAfter.minus(firstProgressAfter);
    }
  }

  /** One processor stage: the consumer group that reads one topic. */
  record Stage(String name, String groupId, String topic, List<Stage> upstream) {

    Stage {
      upstream = List.copyOf(upstream);
    }

    static Stage first(String name, String groupId, String topic) {
      return new Stage(name, groupId, topic, List.of());
    }

    Stage then(String nextName, String nextGroupId, String nextTopic) {
      return new Stage(nextName, nextGroupId, nextTopic, List.of(this));
    }

    @Override
    public String toString() {
      return name;
    }
  }
}
