// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.kafka;

import com.opencop.core.api.general.ports.gateway.objectgroup.GroupChangeReportPublisher;
import com.opencop.core.sdk.model.objectgroup.GroupChangesReported;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.technical.gateway.broker.kafka.HostRecordLimits;
import com.opencop.core.sdk.technical.gateway.broker.kafka.KafkaNaming;
import com.opencop.core.sdk.technical.model.serializer.kafka.KafkaGeoMessageSerializer;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopMessageType;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Queues the Group Changes an extension reported for a source as one of Core's records about the
 * source, the record Connect queues for an on-connect action's changes, so the processor reads both
 * alike. It writes the record itself, so one larger than the broker takes is refused before it is
 * sent, as Connect refuses it.
 */
public class KafkaGroupChangeReportPublisher implements GroupChangeReportPublisher {

  private final KafkaHostRecordSender sender;
  private final KafkaGeoMessageSerializer serializer = new KafkaGeoMessageSerializer();

  public KafkaGroupChangeReportPublisher(KafkaHostRecordSender sender) {
    this.sender = Objects.requireNonNull(sender, "sender");
  }

  /** The written body passes through the sender's serializer as it is. */
  @Override
  public void publish(UUID sourceId, UUID integrationId, List<GroupChange> changes) {
    var body =
        serializer.serialize(
            KafkaNaming.RAW_TOPIC, GroupChangesReported.of(integrationId, changes));
    HostRecordLimits.requireCarried(OpencopMessageType.GROUP_CHANGES_REPORTED, body);
    sender.send(sourceId, OpencopMessageType.GROUP_CHANGES_REPORTED, body);
  }
}
