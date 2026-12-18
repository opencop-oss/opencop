// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.kafka;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import com.opencop.core.sdk.model.objectgroup.GroupChangesReported;
import com.opencop.core.sdk.ports.gateway.broker.BrokerMessage;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.technical.gateway.broker.kafka.HostRecordLimits;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import tools.jackson.databind.ObjectMapper;

class KafkaGroupChangeReportPublisherTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000c1");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-0000000000c2");
  private static final List<GroupChange> EMPTIED =
      List.of(GroupChange.members("alpha", Set.of(), GroupChange.Orphans.HIDE));

  @SuppressWarnings("unchecked")
  private final MessageBrokerProducer<Object> rawProducer = mock(MessageBrokerProducer.class);

  private final KafkaGroupChangeReportPublisher publisher =
      new KafkaGroupChangeReportPublisher(new KafkaHostRecordSender(rawProducer));

  /**
   * The record Connect sends for an on-connect action's changes, so the processor reads both alike:
   * under the source's key, named by its stable type, carrying the reporting integration.
   */
  @Test
  void changesGoUnderTheSourcesKeyNamedByTheirStableTypeWithTheirIntegration() {
    publisher.publish(SOURCE_ID, INTEGRATION_ID, EMPTIED);

    var sent = sent();
    assertThat(sent.key()).isEqualTo(SOURCE_ID.toString());
    assertThat(sent.headers())
        .isEqualTo(
            Map.of(
                OpencopKafkaHeaders.SOURCE_ID.getName(),
                SOURCE_ID.toString(),
                OpencopKafkaHeaders.OPENCOP_TYPE.getName(),
                "group-changes-reported"));
    var read = new ObjectMapper().readValue((byte[]) sent.event(), GroupChangesReported.class);
    assertThat(read.integrationId()).isEqualTo(INTEGRATION_ID);
    assertThat(read.groupChanges()).isEqualTo(EMPTIED);
  }

  /** As Connect refuses them: a record the broker would refuse is never sent. */
  @Test
  void changesLargerThanOneRecordCarriesAreRefusedAndNothingIsSent() {
    // As many 100-character uids as the limit has hundreds of bytes: the quotes and commas
    // between them take the list past it.
    var tooMany =
        IntStream.range(0, HostRecordLimits.MAX_BODY_BYTES / 100)
            .mapToObj("%0100d"::formatted)
            .collect(Collectors.toCollection(LinkedHashSet::new));
    var listed = List.of(GroupChange.members("alpha", tooMany));

    assertThatThrownBy(() -> publisher.publish(SOURCE_ID, INTEGRATION_ID, listed))
        .isInstanceOf(IllegalArgumentException.class);
    verifyNoInteractions(rawProducer);
  }

  /** So a caller whose changes did not reach the broker knows to report them again. */
  @Test
  void changesTheBrokerDidNotAcknowledgeFailTheCaller() {
    var notQueued = new IllegalStateException("broker down");
    doThrow(notQueued).when(rawProducer).sendAll(any());

    assertThatThrownBy(() -> publisher.publish(SOURCE_ID, INTEGRATION_ID, EMPTIED))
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
