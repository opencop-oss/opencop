// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.usecase.event;

import com.opencop.api.connect.ports.usecase.event.EventHandler;
import com.opencop.core.sdk.ports.gateway.broker.BrokerMessage;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * EventHandler that sends raw bytes to Kafka with metadata in headers.
 *
 * <p>This is the RECOMMENDED approach for generic TCP connections: - Zero serialization overhead
 * (no base64 encoding) - Faster: no JSON encode/decode (~50% faster) - Smaller messages: ~80%
 * reduction vs JSON wrapper - Kafka-native pattern (headers for metadata)
 *
 * <p>Headers added: - opencop-source-id: Source server UUID (aligns with processor expectations) -
 * opencop-object-id: A fresh UUID for each message, which the processor passes to its mapper. No
 * opencop-type: on the raw topic it marks only the host's own records.
 *
 * <p>The Processor API will loop through decoders to detect format (CoT XML, GeoJSON, maritime XML,
 * etc.) for each message.
 */
public class RawBytesEventHandler implements EventHandler<byte[]> {

  private final MessageBrokerProducer<byte[]> producer;

  public RawBytesEventHandler(MessageBrokerProducer<byte[]> producer) {
    this.producer = producer;
  }

  @Override
  public void handle(UUID serverId, byte[] rawBytes) {
    Map<String, String> headers = new HashMap<>();
    headers.put(OpencopKafkaHeaders.SOURCE_ID.getName(), serverId.toString());
    headers.put(OpencopKafkaHeaders.OBJECT_ID.getName(), UUID.randomUUID().toString());
    // Keyed by source so one connection's messages are mapped in the order its socket delivered
    // them. The cost is that one busy connection is mapped by a single raw consumer.
    this.producer.sendAll(List.of(BrokerMessage.withKey(serverId.toString(), rawBytes, headers)));
  }
}
