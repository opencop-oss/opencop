// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.config.broker;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.api.general.ports.gateway.dataimport.ImportInstructionPublisher;
import com.opencop.core.api.general.ports.gateway.objectgroup.GroupChangeReportPublisher;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupRecordPublisher;
import com.opencop.core.api.general.technical.gateway.kafka.KafkaHostRecordSender;
import com.opencop.core.sdk.technical.gateway.broker.kafka.config.BaseKafkaConfig;
import com.opencop.core.sdk.technical.model.serializer.kafka.KafkaGeoMessageSerializer;
import java.util.Map;
import org.apache.kafka.clients.producer.ProducerConfig;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class HostRecordBrokerConfigTest {

  private static final long DEFAULT_MAX_BLOCK_MS = 60_000L;
  private static final int AZURE_REQUEST_TIMEOUT_MS = 60_000;
  private static final int DEFAULT_DELIVERY_TIMEOUT_MS = 120_000;
  private static final long BATCHING_LINGER_MS = 20L;
  private static final String BROKER = "localhost:9092";

  /**
   * A group change or an import instruction holds its connection while queueing, so the client must
   * give up soon.
   */
  @Test
  void theRecordProducerStopsBlockingLongBeforeTheClientDefault() {
    var props = recordProducerProperties();

    assertThat(millis(props, ProducerConfig.MAX_BLOCK_MS_CONFIG)).isLessThan(DEFAULT_MAX_BLOCK_MS);
  }

  /** A record still sent after Core stopped waiting would apply a change Core undid. */
  @Test
  void theRecordProducerGivesUpOnARecordWithinCoresWait() {
    var props = recordProducerProperties();

    assertThat(millis(props, ProducerConfig.DELIVERY_TIMEOUT_MS_CONFIG))
        .isLessThanOrEqualTo(HostRecordBrokerConfig.ACKNOWLEDGEMENT_TIMEOUT.toMillis());
  }

  /** The client refuses a delivery timeout shorter than its linger and request timeout together. */
  @Test
  void theRecordProducerTimeoutsAreOnesTheClientAccepts() {
    var props = recordProducerProperties();

    assertThat(millis(props, ProducerConfig.DELIVERY_TIMEOUT_MS_CONFIG))
        .isGreaterThanOrEqualTo(
            millis(props, ProducerConfig.LINGER_MS_CONFIG)
                + millis(props, ProducerConfig.REQUEST_TIMEOUT_MS_CONFIG));
  }

  /**
   * Core writes its Group Change reports itself, to refuse one larger than a record carries before
   * it is sent, so the producer must send a written body as it is, as this serializer does.
   */
  @Test
  void theRecordProducerSendsABodyCoreWroteAsItIs() {
    var props = recordProducerProperties();

    assertThat(props.get(ProducerConfig.VALUE_SERIALIZER_CLASS_CONFIG))
        .isEqualTo(KafkaGeoMessageSerializer.class);
  }

  /**
   * Core's Object Group records and its import instructions share one sender, so one producer and
   * one resetter: two resetters over one producer factory could reset it twice for one fencing.
   */
  @Test
  void coresRecordsAboutASourceShareOneSender() {
    new ApplicationContextRunner()
        .withUserConfiguration(HostRecordBrokerConfig.class)
        .withBean(
            BaseKafkaConfig.class,
            () ->
                new BaseKafkaConfig(
                    Map.<String, Object>of(ProducerConfig.BOOTSTRAP_SERVERS_CONFIG, BROKER)))
        .run(
            context -> {
              assertThat(context).hasSingleBean(KafkaHostRecordSender.class);
              assertThat(context).hasSingleBean(ObjectGroupRecordPublisher.class);
              assertThat(context).hasSingleBean(ImportInstructionPublisher.class);
              assertThat(context).hasSingleBean(GroupChangeReportPublisher.class);
            });
  }

  private static Map<String, Object> recordProducerProperties() {
    return new HostRecordBrokerConfig()
        .hostRecordProducerFactory(
            new BaseKafkaConfig(
                Map.of(
                    ProducerConfig.BOOTSTRAP_SERVERS_CONFIG,
                    BROKER,
                    ProducerConfig.MAX_BLOCK_MS_CONFIG,
                    DEFAULT_MAX_BLOCK_MS,
                    ProducerConfig.REQUEST_TIMEOUT_MS_CONFIG,
                    AZURE_REQUEST_TIMEOUT_MS,
                    ProducerConfig.DELIVERY_TIMEOUT_MS_CONFIG,
                    DEFAULT_DELIVERY_TIMEOUT_MS,
                    ProducerConfig.LINGER_MS_CONFIG,
                    BATCHING_LINGER_MS)))
        .getConfigurationProperties();
  }

  private static long millis(Map<String, Object> props, String key) {
    return ((Number) props.get(key)).longValue();
  }
}
