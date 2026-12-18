// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.kafka;

import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.IMPORT_ID;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.OPENCOP_TYPE;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.SOURCE_ID;

import com.opencop.api.connect.ports.gateway.hostrecord.HostRecordPublisher;
import com.opencop.core.sdk.model.dataimport.ImportInstruction;
import com.opencop.core.sdk.model.media.AttachmentsReported;
import com.opencop.core.sdk.model.objectgroup.GroupChangesReported;
import com.opencop.core.sdk.ports.gateway.broker.BrokerMessage;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.ports.integration.connection.media.MediaAttachment;
import com.opencop.core.sdk.technical.gateway.broker.kafka.HostRecordLimits;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopMessageType;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.ObjectMapper;

/**
 * Publishes the host's records about a connection's source on the raw topic under the source's key,
 * through an acknowledging producer over the one that publishes what connections receive, so the
 * processor applies them in order with it. Their type header tells the processor they are the
 * host's, not a message for the source's mapper. Every kind of host record goes through here, so
 * each is refused alike when larger than one record carries.
 */
public class KafkaHostRecordPublisher implements HostRecordPublisher {

  private static final Logger log = LoggerFactory.getLogger(KafkaHostRecordPublisher.class);

  private final MessageBrokerProducer<byte[]> producer;
  private final ObjectMapper objectMapper;

  /**
   * @param producer an acknowledging producer to the raw topic, over the one that publishes what
   *     connections receive
   */
  public KafkaHostRecordPublisher(
      MessageBrokerProducer<byte[]> producer, ObjectMapper objectMapper) {
    this.producer = producer;
    this.objectMapper = objectMapper;
  }

  @Override
  public void reportGroupChanges(UUID sourceId, UUID integrationId, List<GroupChange> changes) {
    send(
        sourceId,
        OpencopMessageType.GROUP_CHANGES_REPORTED,
        GroupChangesReported.of(integrationId, changes));
  }

  /**
   * Carries the import's id in a header too, as an import's own records do, so a dead-lettered
   * instruction is found by its import; the processor reads its type first.
   */
  @Override
  public void instruct(UUID sourceId, ImportInstruction instruction) {
    send(
        sourceId,
        OpencopMessageType.IMPORT_INSTRUCTION,
        instruction,
        Map.of(IMPORT_ID.getName(), instruction.importId().toString()));
    log.info(
        "Sent the {} instruction for import {} of source {}",
        instruction.kind(),
        instruction.importId(),
        sourceId);
  }

  @Override
  public void reportAttachments(
      UUID sourceId, UUID integrationId, List<MediaAttachment> attachments) {
    send(
        sourceId,
        OpencopMessageType.ATTACHMENTS_REPORTED,
        AttachmentsReported.of(integrationId, attachments));
  }

  /** Refused before sending when too large, so a record the broker would refuse is never sent. */
  private void send(UUID sourceId, OpencopMessageType type, Object hostRecord) {
    send(sourceId, type, hostRecord, Map.of());
  }

  private void send(
      UUID sourceId, OpencopMessageType type, Object hostRecord, Map<String, String> extraHeaders) {
    var body = objectMapper.writeValueAsBytes(hostRecord);
    HostRecordLimits.requireCarried(type, body);
    var source = sourceId.toString();
    var headers = new HashMap<>(extraHeaders);
    headers.put(SOURCE_ID.getName(), source);
    headers.put(OPENCOP_TYPE.getName(), type.value());
    producer.sendAll(List.of(BrokerMessage.withKey(source, body, headers)));
  }
}
