// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.spring.consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.List;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.geojson.Feature;
import org.junit.jupiter.api.Test;
import org.springframework.kafka.listener.BatchListenerFailedException;

class ReadableGeoRecordsTest {

  private static final String TOPIC = "opencop.geo.validated";

  @Test
  void aReadableBatchIsHandedOnWhole() {
    var first = readable();
    var second = readable();

    assertThat(handOn(first, second)).containsExactly(List.of(first.value(), second.value()));
  }

  /** One record that could not be read must not take the rest of its batch down with it. */
  @Test
  void anUnreadableRecordFailsAloneAfterTheRecordsBeforeItAreHandedOn() {
    var before = readable();
    var unreadable = new ConsumerRecord<String, Feature>(TOPIC, 0, 1L, "key", null);
    var after = readable();
    var handed = new ArrayList<List<Feature>>();

    assertThatThrownBy(
            () ->
                ReadableGeoRecords.handOn(
                    List.of(before, unreadable, after),
                    records -> handed.add(records.stream().map(ConsumerRecord::value).toList())))
        .isInstanceOfSatisfying(
            BatchListenerFailedException.class,
            failure -> assertThat(failure.getIndex()).isEqualTo(1));
    assertThat(handed).containsExactly(List.of(before.value()));
  }

  @Test
  void anUnreadableFirstRecordHandsNothingOn() {
    var unreadable = new ConsumerRecord<String, Feature>(TOPIC, 0, 0L, "key", null);
    var handed = new ArrayList<List<Feature>>();

    assertThatThrownBy(
            () ->
                ReadableGeoRecords.handOn(
                    List.of(unreadable, readable()),
                    records -> handed.add(records.stream().map(ConsumerRecord::value).toList())))
        .isInstanceOf(BatchListenerFailedException.class);
    assertThat(handed).isEmpty();
  }

  @Test
  void anEmptyBatchHandsNothingOn() {
    assertThat(handOn()).isEmpty();
  }

  /** What the handler was handed, in order, as the features it received. */
  @SafeVarargs
  private static List<List<Feature>> handOn(ConsumerRecord<String, Feature>... records) {
    var handed = new ArrayList<List<Feature>>();
    ReadableGeoRecords.handOn(
        List.of(records),
        readable -> handed.add(readable.stream().map(ConsumerRecord::value).toList()));
    return handed;
  }

  private static ConsumerRecord<String, Feature> readable() {
    return new ConsumerRecord<>(TOPIC, 0, 0L, "key", new Feature());
  }
}
