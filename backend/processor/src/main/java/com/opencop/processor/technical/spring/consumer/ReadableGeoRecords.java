// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.spring.consumer;

import java.util.List;
import java.util.function.Consumer;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.geojson.Feature;
import org.springframework.core.log.LogAccessor;
import org.springframework.kafka.listener.BatchListenerFailedException;
import org.springframework.kafka.support.KafkaUtils;
import org.springframework.kafka.support.serializer.SerializationUtils;

/**
 * Hands a batch from a geo pipeline topic to its handler, up to the first record that could not be
 * read. That record fails alone: the records before it are handed on, then the batch fails at its
 * index, so the error handler dead-letters that record and delivers the rest again rather than
 * dead-lettering the whole batch.
 */
final class ReadableGeoRecords {

  private static final LogAccessor LOG = new LogAccessor(ReadableGeoRecords.class);

  private ReadableGeoRecords() {}

  static void handOn(
      List<ConsumerRecord<String, Feature>> records,
      Consumer<List<ConsumerRecord<String, Feature>>> handler) {
    for (var index = 0; index < records.size(); index++) {
      var consumerRecord = records.get(index);
      if (consumerRecord.value() == null) {
        if (index > 0) {
          handler.accept(records.subList(0, index));
        }
        throw unreadable(consumerRecord, index);
      }
    }
    if (!records.isEmpty()) {
      handler.accept(records);
    }
  }

  /** Fails the batch at the record that could not be read, with why it could not be read. */
  private static BatchListenerFailedException unreadable(
      ConsumerRecord<String, Feature> consumerRecord, int index) {
    Throwable cause =
        SerializationUtils.getExceptionFromHeader(
            consumerRecord, KafkaUtils.VALUE_DESERIALIZER_EXCEPTION_HEADER, LOG);
    if (cause == null) {
      cause = new IllegalStateException("The record has no value");
    }
    return new BatchListenerFailedException(
        "Could not read the record at offset " + consumerRecord.offset(), cause, index);
  }
}
