// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.kafka;

import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.CONTENT_KIND;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.IMPORT_ID;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.MAPPER_ID;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.OBJECT_ID;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.SOURCE_ID;

import com.opencop.api.connect.ports.gateway.dataimport.ImportPublisher;
import com.opencop.core.sdk.model.dataimport.FileImport;
import com.opencop.core.sdk.model.dataimport.ImportEnvelope;
import com.opencop.core.sdk.ports.gateway.broker.BrokerMessage;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.technical.gateway.blob.BlobConnectionFileStorage;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.ObjectMapper;

/**
 * Publishes imports on the raw topic under the source's key, through an acknowledging producer over
 * the one that publishes what connections receive, so the processor maps them in order with it.
 * Each returns once the broker acknowledged it, so an instruction about an import sent after,
 * through any producer, comes after all of it. An import's payloads and files carry its id; a file
 * goes as an import envelope naming where the connection keeps it, as a layer import's does.
 */
public class KafkaImportPublisher implements ImportPublisher {

  private static final Logger log = LoggerFactory.getLogger(KafkaImportPublisher.class);

  private final MessageBrokerProducer<byte[]> producer;
  private final ObjectMapper objectMapper;

  /**
   * @param producer an acknowledging producer to the raw topic, over the one that publishes what
   *     connections receive
   */
  public KafkaImportPublisher(MessageBrokerProducer<byte[]> producer, ObjectMapper objectMapper) {
    this.producer = producer;
    this.objectMapper = objectMapper;
  }

  @Override
  public void publish(
      UUID sourceId,
      UUID integrationId,
      UUID importId,
      List<byte[]> payloads,
      List<FileImport> files) {
    var source = sourceId.toString();
    var messages = new ArrayList<BrokerMessage<byte[]>>(payloads.size() + files.size());
    payloads.forEach(
        payload ->
            messages.add(BrokerMessage.withKey(source, payload, importHeaders(source, importId))));
    files.forEach(file -> messages.add(fileEnvelope(sourceId, integrationId, importId, file)));
    producer.sendAll(messages);
    log.info(
        "Published import {} for source {} of integration {}: {} payloads, {} files",
        importId,
        sourceId,
        integrationId,
        payloads.size(),
        files.size());
  }

  /** As a layer import's file is: an envelope naming where the connection keeps the file. */
  private BrokerMessage<byte[]> fileEnvelope(
      UUID sourceId, UUID integrationId, UUID importId, FileImport file) {
    var source = sourceId.toString();
    var envelope =
        new ImportEnvelope(
            BlobConnectionFileStorage.blobKey(sourceId, integrationId, file.file()),
            null,
            null,
            null);
    var headers = new HashMap<>(importHeaders(source, importId));
    headers.put(MAPPER_ID.getName(), file.mapperId().toString());
    headers.put(CONTENT_KIND.getName(), ImportEnvelope.CONTENT_KIND);
    return BrokerMessage.withKey(source, objectMapper.writeValueAsBytes(envelope), headers);
  }

  /** The headers every record of an import carries: its source, its own id, and its import. */
  private static Map<String, String> importHeaders(String source, UUID importId) {
    return Map.of(
        SOURCE_ID.getName(),
        source,
        OBJECT_ID.getName(),
        UUID.randomUUID().toString(),
        IMPORT_ID.getName(),
        importId.toString());
  }
}
