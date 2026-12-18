// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.kafka;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.opencop.core.sdk.model.dataimport.ImportInstruction;
import com.opencop.core.sdk.model.media.AttachmentsReported;
import com.opencop.core.sdk.model.objectgroup.GroupChangesReported;
import com.opencop.core.sdk.ports.gateway.broker.BrokerMessage;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.ports.integration.connection.media.MediaAttachment;
import com.opencop.core.sdk.technical.gateway.broker.kafka.HostRecordLimits;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.ObjectMapper;

class KafkaHostRecordPublisherTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("4de74721-1dcc-4ce4-8124-c82a284f3a62");
  private static final String GROUP_KEY = "group-alpha";
  private static final ObjectMapper JSON = new ObjectMapper();

  @SuppressWarnings("unchecked")
  private final MessageBrokerProducer<byte[]> rawProducer = mock(MessageBrokerProducer.class);

  private final KafkaHostRecordPublisher publisher =
      new KafkaHostRecordPublisher(rawProducer, JSON);

  @Test
  void reportedChangesGoTogetherUnderTheSourcesKeyNamedByTheirStableType() {
    var changes =
        List.of(
            GroupChange.members(GROUP_KEY, new LinkedHashSet<>(List.of("object-1"))),
            GroupChange.retire("group-bravo"));

    publisher.reportGroupChanges(SOURCE_ID, INTEGRATION_ID, changes);

    var sent = sent();
    assertThat(sent.key()).isEqualTo(SOURCE_ID.toString());
    assertThat(sent.headers())
        .isEqualTo(
            Map.of(
                OpencopKafkaHeaders.SOURCE_ID.getName(),
                SOURCE_ID.toString(),
                OpencopKafkaHeaders.OPENCOP_TYPE.getName(),
                "group-changes-reported"));
    var reported = JSON.readValue(sent.event(), GroupChangesReported.class);
    assertThat(reported.integrationId()).isEqualTo(INTEGRATION_ID);
    assertThat(reported.groupChanges()).isEqualTo(changes);
  }

  @Test
  void changesTooLargeForOneRecordAreRefusedAndNothingIsSent() {
    // As many 100-character uids as the limit has hundreds of bytes: the quotes and commas
    // between them take the list past it.
    var members =
        IntStream.range(0, HostRecordLimits.MAX_BODY_BYTES / 100)
            .mapToObj("%0100d"::formatted)
            .collect(Collectors.toCollection(LinkedHashSet::new));

    assertThatIllegalArgumentException()
        .isThrownBy(
            () ->
                publisher.reportGroupChanges(
                    SOURCE_ID, INTEGRATION_ID, List.of(GroupChange.members(GROUP_KEY, members))));

    verify(rawProducer, never()).sendAll(any());
  }

  /**
   * Under the source's key, as its imports are, so it is applied after them; its type header tells
   * the processor it is the host's own record, and its import's id lets a dead-lettered one be
   * found by that import.
   */
  @Test
  void anInstructionGoesUnderTheSourcesKeyNamedByItsStableTypeAndItsImport() {
    var importId = UUID.randomUUID();
    var instruction = ImportInstruction.join(importId, GROUP_KEY, INTEGRATION_ID);

    publisher.instruct(SOURCE_ID, instruction);

    var sent = sent();
    assertThat(sent.key()).isEqualTo(SOURCE_ID.toString());
    assertThat(sent.headers())
        .isEqualTo(
            Map.of(
                OpencopKafkaHeaders.SOURCE_ID.getName(),
                SOURCE_ID.toString(),
                OpencopKafkaHeaders.OPENCOP_TYPE.getName(),
                "import-instruction",
                OpencopKafkaHeaders.IMPORT_ID.getName(),
                importId.toString()));
    assertThat(JSON.readValue(sent.event(), ImportInstruction.class)).isEqualTo(instruction);
  }

  /** Under the source's key, as its imports are, so they are linked after the items they name. */
  @Test
  void attachmentsGoTogetherUnderTheSourcesKeyNamedByTheirStableType() {
    var attachments = List.of(new MediaAttachment("marker-1", "a".repeat(64)));

    publisher.reportAttachments(SOURCE_ID, INTEGRATION_ID, attachments);

    var sent = sent();
    assertThat(sent.key()).isEqualTo(SOURCE_ID.toString());
    assertThat(sent.headers())
        .isEqualTo(
            Map.of(
                OpencopKafkaHeaders.SOURCE_ID.getName(),
                SOURCE_ID.toString(),
                OpencopKafkaHeaders.OPENCOP_TYPE.getName(),
                "attachments-reported"));
    var reported = JSON.readValue(sent.event(), AttachmentsReported.class);
    assertThat(reported.integrationId()).isEqualTo(INTEGRATION_ID);
    assertThat(reported.mediaAttachments()).isEqualTo(attachments);
  }

  /** A record the broker did not acknowledge fails its caller, which sees it was not recorded. */
  @Test
  void aRecordTheBrokerDidNotAcknowledgeFailsItsCaller() {
    var refused = new IllegalStateException("not acknowledged");
    doThrow(refused).when(rawProducer).sendAll(any());
    var changes = List.of(GroupChange.retire(GROUP_KEY));

    assertThatThrownBy(() -> publisher.reportGroupChanges(SOURCE_ID, INTEGRATION_ID, changes))
        .isSameAs(refused);
  }

  @SuppressWarnings("unchecked")
  private BrokerMessage<byte[]> sent() {
    ArgumentCaptor<Collection<BrokerMessage<byte[]>>> captor =
        ArgumentCaptor.forClass(Collection.class);
    verify(rawProducer).sendAll(captor.capture());
    assertThat(captor.getValue()).hasSize(1);
    return captor.getValue().iterator().next();
  }
}
