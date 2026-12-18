// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.kafka;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.opencop.core.api.general.business.model.objectgroup.ObjectGroupCreation;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupDeleted;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupReactivated;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupRenamed;
import com.opencop.core.sdk.ports.gateway.broker.BrokerMessage;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;

class KafkaObjectGroupRecordPublisherTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
  private static final String KEY = "alpha";

  @SuppressWarnings("unchecked")
  private final MessageBrokerProducer<Object> rawProducer = mock(MessageBrokerProducer.class);

  private final KafkaObjectGroupRecordPublisher publisher =
      new KafkaObjectGroupRecordPublisher(new KafkaHostRecordSender(rawProducer));

  @ParameterizedTest
  @CsvSource({"true, DELETED", "false, ALREADY_DELETED"})
  void aDeletionGoesUnderTheSourcesKeyNamedByItsStableType(
      boolean found, ObjectGroupDeleted.Change change) {
    publisher.publishDeleted(SOURCE_ID, KEY, found);

    assertThat(sent())
        .isEqualTo(
            BrokerMessage.withKey(
                SOURCE_ID.toString(),
                new ObjectGroupDeleted(KEY, change),
                headers("object-group-deleted")));
  }

  @ParameterizedTest
  @CsvSource({"CREATE, CREATED", "REACTIVATE, REACTIVATED", "REPEAT, REPEATED"})
  void aReactivationGoesUnderTheSourcesKeyNamedByItsStableType(
      ObjectGroupCreation creation, ObjectGroupReactivated.Change change) {
    publisher.publishReactivated(SOURCE_ID, KEY, creation);

    assertThat(sent())
        .isEqualTo(
            BrokerMessage.withKey(
                SOURCE_ID.toString(),
                new ObjectGroupReactivated(KEY, change),
                headers("object-group-reactivated")));
  }

  @Test
  void aRenameGoesUnderTheSourcesKeyNamedByItsStableType() {
    publisher.publishRenamed(SOURCE_ID, KEY);

    assertThat(sent())
        .isEqualTo(
            BrokerMessage.withKey(
                SOURCE_ID.toString(),
                new ObjectGroupRenamed(KEY),
                headers("object-group-renamed")));
  }

  @Test
  void aRecordTheBrokerDidNotAcknowledgeFailsTheCaller() {
    var notQueued = new IllegalStateException("broker down");
    doThrow(notQueued).when(rawProducer).sendAll(any());

    assertThatThrownBy(
            () -> publisher.publishReactivated(SOURCE_ID, KEY, ObjectGroupCreation.CREATE))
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

  private static Map<String, String> headers(String type) {
    return Map.of(
        OpencopKafkaHeaders.SOURCE_ID.getName(),
        SOURCE_ID.toString(),
        OpencopKafkaHeaders.OPENCOP_TYPE.getName(),
        type);
  }
}
