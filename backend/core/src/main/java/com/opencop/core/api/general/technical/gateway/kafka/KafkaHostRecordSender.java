// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.kafka;

import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.OPENCOP_TYPE;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.SOURCE_ID;

import com.opencop.core.sdk.ports.gateway.broker.BrokerMessage;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopMessageType;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Queues one of Core's records about a source on the raw topic under the source's key, the
 * partition the source's own messages take, so the processor applies it in order with them. Its
 * type header tells the processor it is the host's, not a message for the source's mapper. Every
 * kind of Core's records about a source goes through one sender, so through one producer.
 */
public class KafkaHostRecordSender {

  private final MessageBrokerProducer<Object> rawProducer;

  /**
   * @param rawProducer a producer to the raw topic that returns once the broker acknowledged
   */
  public KafkaHostRecordSender(MessageBrokerProducer<Object> rawProducer) {
    this.rawProducer = Objects.requireNonNull(rawProducer, "rawProducer");
  }

  /** Returns once the broker acknowledged the record, and fails its caller otherwise. */
  public void send(UUID sourceId, OpencopMessageType type, Object hostRecord) {
    send(sourceId, type, hostRecord, Map.of());
  }

  /** As {@link #send(UUID, OpencopMessageType, Object)}, with headers of its own besides. */
  public void send(
      UUID sourceId, OpencopMessageType type, Object hostRecord, Map<String, String> extraHeaders) {
    var source = sourceId.toString();
    var headers = new HashMap<>(extraHeaders);
    headers.put(SOURCE_ID.getName(), source);
    headers.put(OPENCOP_TYPE.getName(), type.value());
    rawProducer.sendAll(List.of(BrokerMessage.withKey(source, hostRecord, headers)));
  }
}
