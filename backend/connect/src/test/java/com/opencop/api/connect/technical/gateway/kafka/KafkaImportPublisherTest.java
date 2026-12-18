// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.kafka;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.opencop.core.sdk.model.dataimport.FileImport;
import com.opencop.core.sdk.model.dataimport.ImportEnvelope;
import com.opencop.core.sdk.ports.gateway.broker.BrokerMessage;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.technical.gateway.blob.BlobConnectionFileStorage;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.ObjectMapper;

class KafkaImportPublisherTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
  private static final UUID IMPORT_ID = UUID.fromString("00000000-0000-4000-8000-0000000000b1");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("4de74721-1dcc-4ce4-8124-c82a284f3a62");
  private static final ObjectMapper JSON = new ObjectMapper();

  @SuppressWarnings("unchecked")
  private final MessageBrokerProducer<byte[]> producer = mock(MessageBrokerProducer.class);

  private final KafkaImportPublisher publisher = new KafkaImportPublisher(producer, JSON);

  /** As what the connection receives, under its key, marked with the import it belongs to. */
  @Test
  void aPayloadGoesUnderTheSourcesKeyMarkedWithItsImport() {
    var payload = new byte[] {1, 2};

    publisher.publish(SOURCE_ID, INTEGRATION_ID, IMPORT_ID, List.of(payload), List.of());

    var sent = sent().getFirst();
    assertThat(sent.key()).isEqualTo(SOURCE_ID.toString());
    assertThat(sent.event()).isEqualTo(payload);
    assertThat(sent.headers())
        .containsEntry(OpencopKafkaHeaders.SOURCE_ID.getName(), SOURCE_ID.toString())
        .containsEntry(OpencopKafkaHeaders.IMPORT_ID.getName(), IMPORT_ID.toString())
        .containsKey(OpencopKafkaHeaders.OBJECT_ID.getName())
        .doesNotContainKey(OpencopKafkaHeaders.OPENCOP_TYPE.getName());
  }

  /**
   * As a layer import's file is: an envelope naming where the file is kept, which the processor
   * reads it from, marked with the mapper that reads it and the import it belongs to, and with no
   * layer, so its objects land on the source.
   */
  @Test
  void aFileGoesAsAnImportEnvelopeNamingWhereTheConnectionKeepsIt() {
    var file = UUID.fromString("00000000-0000-4000-8000-0000000000c1");
    var mapperId = UUID.fromString("00000000-0000-4000-8000-0000000000d1");

    publisher.publish(
        SOURCE_ID, INTEGRATION_ID, IMPORT_ID, List.of(), List.of(new FileImport(file, mapperId)));

    var sent = sent().getFirst();
    assertThat(sent.key()).isEqualTo(SOURCE_ID.toString());
    assertThat(sent.headers())
        .containsEntry(OpencopKafkaHeaders.SOURCE_ID.getName(), SOURCE_ID.toString())
        .containsEntry(OpencopKafkaHeaders.IMPORT_ID.getName(), IMPORT_ID.toString())
        .containsEntry(OpencopKafkaHeaders.MAPPER_ID.getName(), mapperId.toString())
        .containsEntry(OpencopKafkaHeaders.CONTENT_KIND.getName(), ImportEnvelope.CONTENT_KIND)
        .containsKey(OpencopKafkaHeaders.OBJECT_ID.getName())
        .doesNotContainKey(OpencopKafkaHeaders.LAYER_ID.getName())
        .doesNotContainKey(OpencopKafkaHeaders.OPENCOP_TYPE.getName());
    assertThat(JSON.readValue(sent.event(), ImportEnvelope.class).blobKey())
        .isEqualTo(BlobConnectionFileStorage.blobKey(SOURCE_ID, INTEGRATION_ID, file));
  }

  /** In one acknowledged send: the payloads, then the files, each its own record. */
  @Test
  void anImportGoesAsOneSendOfItsPayloadsThenItsFiles() {
    var first = new byte[] {1};
    var second = new byte[] {2};
    var file = new FileImport(UUID.randomUUID(), UUID.randomUUID());

    publisher.publish(SOURCE_ID, INTEGRATION_ID, IMPORT_ID, List.of(first, second), List.of(file));

    var sent = sent();
    assertThat(sent).hasSize(3);
    assertThat(sent.subList(0, 2)).extracting(BrokerMessage::event).containsExactly(first, second);
    assertThat(sent.get(2).headers())
        .containsEntry(OpencopKafkaHeaders.MAPPER_ID.getName(), file.mapperId().toString());
    assertThat(sent)
        .extracting(message -> message.headers().get(OpencopKafkaHeaders.OBJECT_ID.getName()))
        .doesNotHaveDuplicates();
  }

  /** An import the broker did not acknowledge fails its caller, which tries it again. */
  @Test
  void anImportTheBrokerDidNotAcknowledgeFailsItsCaller() {
    var refused = new IllegalStateException("not acknowledged");
    doThrow(refused).when(producer).sendAll(any());

    assertThatThrownBy(
            () ->
                publisher.publish(
                    SOURCE_ID, INTEGRATION_ID, IMPORT_ID, List.of(new byte[] {1}), List.of()))
        .isSameAs(refused);
  }

  /** The records of the one send the publisher made, in order. */
  @SuppressWarnings({"unchecked", "rawtypes"})
  private List<BrokerMessage<byte[]>> sent() {
    ArgumentCaptor<Collection<BrokerMessage<byte[]>>> captor =
        ArgumentCaptor.forClass((Class) Collection.class);
    verify(producer).sendAll(captor.capture());
    return List.copyOf(captor.getValue());
  }
}
