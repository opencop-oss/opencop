// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.integration.benchmark;

import com.opencop.processor.integration.benchmark.plugin.BenchmarkIngressMapper;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * The traffic of a set of connections, as benchmark plugin commands, over a fixed set of objects
 * per source.
 *
 * <p>Object updates repeatedly report every object, each message newer than the last so the cache
 * accepts it. A grouped workload starts with each object in one of its source's groups. Membership
 * churn reports nothing but changes to those memberships: each object leaves its group, then joins
 * it again on its next turn.
 */
final class BenchmarkWorkload {

  static final double BASE_LATITUDE = 40.0;
  static final double BASE_LONGITUDE = -100.0;
  private static final String OBJECT_PREFIX = "object-";
  private static final String GROUP_PREFIX = "group-";
  private static final double STEP_DEGREES = 0.0001;
  private static final int POSITION_WRAP = 1_000;
  private static final int NO_GROUPS = 0;

  /** What a workload's messages report. */
  private enum Traffic {
    OBJECT_UPDATES,
    MEMBERSHIP_CHANGES
  }

  private final List<UUID> sourceIds;
  private final int objectsPerSource;
  private final int groupsPerSource;
  private final Traffic traffic;

  private BenchmarkWorkload(
      List<UUID> sourceIds, int objectsPerSource, int groupsPerSource, Traffic traffic) {
    this.sourceIds = List.copyOf(sourceIds);
    this.objectsPerSource = objectsPerSource;
    this.groupsPerSource = groupsPerSource;
    this.traffic = traffic;
  }

  /** Updates of objects in no group. */
  static BenchmarkWorkload ungrouped(List<UUID> sourceIds, int objectsPerSource) {
    return new BenchmarkWorkload(sourceIds, objectsPerSource, NO_GROUPS, Traffic.OBJECT_UPDATES);
  }

  /** Updates of objects each in one of their source's groups, once {@link #memberships()} ran. */
  static BenchmarkWorkload grouped(
      List<UUID> sourceIds, int objectsPerSource, int groupsPerSource) {
    return new BenchmarkWorkload(
        sourceIds, objectsPerSource, groupsPerSource, Traffic.OBJECT_UPDATES);
  }

  /**
   * Nothing but each object leaving and joining its group in turn, once {@link #memberships()} ran.
   */
  static BenchmarkWorkload membershipChurn(
      List<UUID> sourceIds, int objectsPerSource, int groupsPerSource) {
    return new BenchmarkWorkload(
        sourceIds, objectsPerSource, groupsPerSource, Traffic.MEMBERSHIP_CHANGES);
  }

  List<UUID> sourceIds() {
    return sourceIds;
  }

  UUID sourceOf(long sequence) {
    return sourceIds.get(sourceIndex(sequence));
  }

  /** Whether its messages update objects, rather than change their memberships. */
  boolean reportsObjects() {
    return traffic == Traffic.OBJECT_UPDATES;
  }

  byte[] message(long sequence, Instant eventTime) {
    var objectId = objectId(sourceIndex(sequence), objectIndex(sequence));
    if (!reportsObjects()) {
      return command(membershipCommand(sequence), objectId, groupOf(objectIndex(sequence)));
    }
    var step = (sequence % POSITION_WRAP) * STEP_DEGREES;
    return command(
        BenchmarkIngressMapper.OBJECT,
        objectId,
        String.valueOf(BASE_LATITUDE + step),
        String.valueOf(BASE_LONGITUDE + step),
        String.valueOf(eventTime.toEpochMilli()));
  }

  /** Each object's turns alternate: it leaves its group, then joins it again. */
  private String membershipCommand(long sequence) {
    if (isJoin(sequence)) {
      return BenchmarkIngressMapper.JOIN;
    }
    return BenchmarkIngressMapper.LEAVE;
  }

  /**
   * Every object comes round once in each run of {@code objectCount()} consecutive messages, so an
   * object's turn is the number of such runs before its message.
   */
  private boolean isJoin(long sequence) {
    return (sequence / objectCount()) % 2 == 1;
  }

  /**
   * How many memberships churn leaves once the messages before {@code nextSequence} are recorded:
   * those whose last change, in the last turn, was a join.
   */
  long membershipsAfter(long nextSequence) {
    var members = 0L;
    for (var sequence = nextSequence - objectCount(); sequence < nextSequence; sequence++) {
      if (isJoin(sequence)) {
        members++;
      }
    }
    return members;
  }

  /** How many objects the workload's sources report between them. */
  long objectCount() {
    return (long) sourceIds.size() * objectsPerSource;
  }

  /** Every object joining its group, per source: the memberships a grouped workload starts from. */
  List<SourceMessage> memberships() {
    var joins = new ArrayList<SourceMessage>();
    for (var sourceIndex = 0; sourceIndex < sourceIds.size(); sourceIndex++) {
      for (var objectIndex = 0; objectIndex < objectsPerSource; objectIndex++) {
        joins.add(
            new SourceMessage(
                sourceIds.get(sourceIndex),
                command(
                    BenchmarkIngressMapper.JOIN,
                    objectId(sourceIndex, objectIndex),
                    groupOf(objectIndex))));
      }
    }
    return joins;
  }

  static byte[] command(String... words) {
    return String.join(" ", words).getBytes(StandardCharsets.UTF_8);
  }

  static String objectId(int sourceIndex, int objectIndex) {
    return OBJECT_PREFIX + sourceIndex + "-" + objectIndex;
  }

  private int sourceIndex(long sequence) {
    return (int) (sequence % sourceIds.size());
  }

  private int objectIndex(long sequence) {
    return (int) ((sequence / sourceIds.size()) % objectsPerSource);
  }

  private String groupOf(int objectIndex) {
    return GROUP_PREFIX + (objectIndex % groupsPerSource);
  }

  /** One raw message of one source. */
  record SourceMessage(UUID source, byte[] payload) {}
}
