// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.spring.consumer;

import com.opencop.processor.ports.business.usecase.event.RealTimeEventHandler;
import java.util.List;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.geojson.Feature;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

@Component
public class RealTimeConsumer {

  private static final Logger log = LoggerFactory.getLogger(RealTimeConsumer.class);

  private final RealTimeEventHandler<List<Feature>> usecase;

  RealTimeConsumer(final RealTimeEventHandler<List<Feature>> usecase) {
    this.usecase = usecase;
  }

  @KafkaListener(
      id = "realTimeConsumer",
      topics = "${opencop.messaging-broker.listeners.realTime.topic}",
      containerFactory = "realTimeFactory")
  public void realTimeEvent(List<ConsumerRecord<String, Feature>> records) {
    long startedAtNanos = System.nanoTime();
    log.debug("Consuming real-time batch: count={}", records.size());

    try {
      ReadableGeoRecords.handOn(
          records,
          readable -> usecase.process(readable.stream().map(ConsumerRecord::value).toList()));
      log.info(
          "Real-time batch processed successfully: count={}, durationMs={}",
          records.size(),
          ConsumerLogSupport.elapsedMillisSince(startedAtNanos));
    } catch (Exception e) {
      log.error(
          "Real-time batch failed: count={}, durationMs={}, featureIds={}",
          records.size(),
          ConsumerLogSupport.elapsedMillisSince(startedAtNanos),
          ConsumerLogSupport.featureIds(records.stream().map(ConsumerRecord::value).toList()),
          e);
      throw e;
    }
  }
}
