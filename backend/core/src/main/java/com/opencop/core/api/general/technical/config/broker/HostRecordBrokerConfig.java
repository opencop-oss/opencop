// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.config.broker;

import com.opencop.core.api.general.ports.gateway.dataimport.ImportInstructionPublisher;
import com.opencop.core.api.general.ports.gateway.objectgroup.GroupChangeReportPublisher;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupRecordPublisher;
import com.opencop.core.api.general.technical.gateway.kafka.KafkaGroupChangeReportPublisher;
import com.opencop.core.api.general.technical.gateway.kafka.KafkaHostRecordSender;
import com.opencop.core.api.general.technical.gateway.kafka.KafkaImportInstructionPublisher;
import com.opencop.core.api.general.technical.gateway.kafka.KafkaObjectGroupRecordPublisher;
import com.opencop.core.sdk.technical.gateway.broker.kafka.AcknowledgingKafkaProducer;
import com.opencop.core.sdk.technical.gateway.broker.kafka.CoordinatedProducerFactoryResetter;
import com.opencop.core.sdk.technical.gateway.broker.kafka.KafkaNaming;
import com.opencop.core.sdk.technical.gateway.broker.kafka.config.BaseKafkaConfig;
import com.opencop.core.sdk.technical.model.serializer.kafka.KafkaGeoMessageSerializer;
import java.time.Duration;
import java.util.HashMap;
import org.apache.kafka.clients.producer.ProducerConfig;
import org.apache.kafka.common.serialization.StringSerializer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.core.KafkaTemplate;

/**
 * Queues Core's records about a source for the processor, on the raw topic in order with the
 * source's own messages: its Object Group records, the Group Changes its extensions report, and its
 * instructions about the source's imports.
 */
@Configuration(proxyBeanMethods = false)
public class HostRecordBrokerConfig {

  // A caller waits while its record is queued, holding its connection's lock, as a group change and
  // an import instruction do, so a broker that cannot be reached fails it within these two, not
  // after the client's default minute of blocking.
  // The client stops sending the record once the wait ends, so a change undone for a timeout is not
  // applied minutes later; only a producer the broker fenced is reset and sends once more.
  private static final Duration BLOCK_TIMEOUT = Duration.ofSeconds(5);
  static final Duration ACKNOWLEDGEMENT_TIMEOUT = Duration.ofSeconds(5);
  private static final long NO_LINGER = 0L;
  private static final String ALL_REPLICAS = "all";

  /** A bean, so its producer is closed on shutdown. Records are written as JSON. */
  @Bean
  DefaultKafkaProducerFactory<String, Object> hostRecordProducerFactory(
      BaseKafkaConfig baseKafkaConfig) {
    var props = new HashMap<String, Object>();
    props.put(ProducerConfig.ACKS_CONFIG, ALL_REPLICAS);
    props.put(ProducerConfig.ENABLE_IDEMPOTENCE_CONFIG, true);
    props.put(ProducerConfig.KEY_SERIALIZER_CLASS_CONFIG, StringSerializer.class);
    props.put(ProducerConfig.VALUE_SERIALIZER_CLASS_CONFIG, KafkaGeoMessageSerializer.class);
    props.putAll(baseKafkaConfig.props());
    props.put(ProducerConfig.MAX_BLOCK_MS_CONFIG, BLOCK_TIMEOUT.toMillis());
    int acknowledgementTimeoutMs = Math.toIntExact(ACKNOWLEDGEMENT_TIMEOUT.toMillis());
    props.put(ProducerConfig.REQUEST_TIMEOUT_MS_CONFIG, acknowledgementTimeoutMs);
    props.put(ProducerConfig.DELIVERY_TIMEOUT_MS_CONFIG, acknowledgementTimeoutMs);
    props.put(ProducerConfig.LINGER_MS_CONFIG, NO_LINGER);
    return new DefaultKafkaProducerFactory<>(props);
  }

  /**
   * The one sender of Core's records about a source, over one producer and one resetter: a resetter
   * coordinates only the callers sharing it, so one per producer factory resets it once a fencing.
   */
  @Bean
  KafkaHostRecordSender hostRecordSender(
      DefaultKafkaProducerFactory<String, Object> hostRecordProducerFactory) {
    return new KafkaHostRecordSender(
        new AcknowledgingKafkaProducer<>(
            KafkaNaming.RAW_TOPIC,
            new KafkaTemplate<>(hostRecordProducerFactory),
            ACKNOWLEDGEMENT_TIMEOUT,
            new CoordinatedProducerFactoryResetter(hostRecordProducerFactory::reset)));
  }

  @Bean
  ObjectGroupRecordPublisher objectGroupRecordPublisher(KafkaHostRecordSender hostRecordSender) {
    return new KafkaObjectGroupRecordPublisher(hostRecordSender);
  }

  @Bean
  ImportInstructionPublisher importInstructionPublisher(KafkaHostRecordSender hostRecordSender) {
    return new KafkaImportInstructionPublisher(hostRecordSender);
  }

  @Bean
  GroupChangeReportPublisher groupChangeReportPublisher(KafkaHostRecordSender hostRecordSender) {
    return new KafkaGroupChangeReportPublisher(hostRecordSender);
  }
}
