// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.kafka;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.opencop.core.sdk.model.dataimport.ImportInstruction;
import com.opencop.core.sdk.ports.gateway.broker.BrokerMessage;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class KafkaImportInstructionPublisherTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
  private static final UUID IMPORT_ID = UUID.fromString("00000000-0000-4000-8000-0000000000b1");

  @SuppressWarnings("unchecked")
  private final MessageBrokerProducer<Object> rawProducer = mock(MessageBrokerProducer.class);

  private final KafkaImportInstructionPublisher publisher =
      new KafkaImportInstructionPublisher(new KafkaHostRecordSender(rawProducer));

  /** Its import's id lets a dead-lettered instruction be found by that import. */
  @Test
  void anInstructionGoesUnderTheSourcesKeyNamedByItsStableTypeAndItsImport() {
    publisher.publish(SOURCE_ID, ImportInstruction.hide(IMPORT_ID));

    assertThat(sent())
        .isEqualTo(
            BrokerMessage.withKey(
                SOURCE_ID.toString(),
                ImportInstruction.hide(IMPORT_ID),
                Map.of(
                    OpencopKafkaHeaders.SOURCE_ID.getName(),
                    SOURCE_ID.toString(),
                    OpencopKafkaHeaders.OPENCOP_TYPE.getName(),
                    "import-instruction",
                    OpencopKafkaHeaders.IMPORT_ID.getName(),
                    IMPORT_ID.toString())));
  }

  /** So a caller whose instruction did not reach the broker knows to send it again. */
  @Test
  void anInstructionTheBrokerDidNotAcknowledgeFailsTheCaller() {
    var notQueued = new IllegalStateException("broker down");
    doThrow(notQueued).when(rawProducer).sendAll(any());

    assertThatThrownBy(() -> publisher.publish(SOURCE_ID, ImportInstruction.forget(IMPORT_ID)))
        .isSameAs(notQueued);
  }

  @SuppressWarnings("unchecked")
  private BrokerMessage<Object> sent() {
    ArgumentCaptor<Collection<BrokerMessage<Object>>> captor =
        ArgumentCaptor.forClass(Collection.class);
    verify(rawProducer).sendAll(captor.capture());
    assertThat(captor.getValue()).hasSize(1);
    return captor.getValue().iterator().next();
  }
}
