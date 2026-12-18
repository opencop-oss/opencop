// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.kafka;

import com.opencop.core.api.general.business.model.objectgroup.ObjectGroupCreation;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupRecordPublisher;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupDeleted;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupReactivated;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupRenamed;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopMessageType;
import java.util.Objects;
import java.util.UUID;

/** Queues Core's Object Group records for the processor, as Core's records about their source. */
public class KafkaObjectGroupRecordPublisher implements ObjectGroupRecordPublisher {

  private final KafkaHostRecordSender sender;

  public KafkaObjectGroupRecordPublisher(KafkaHostRecordSender sender) {
    this.sender = Objects.requireNonNull(sender, "sender");
  }

  @Override
  public void publishDeleted(UUID sourceId, String groupKey, boolean found) {
    var change =
        found ? ObjectGroupDeleted.Change.DELETED : ObjectGroupDeleted.Change.ALREADY_DELETED;
    sender.send(
        sourceId,
        OpencopMessageType.OBJECT_GROUP_DELETED,
        new ObjectGroupDeleted(groupKey, change));
  }

  @Override
  public void publishReactivated(UUID sourceId, String groupKey, ObjectGroupCreation creation) {
    sender.send(
        sourceId,
        OpencopMessageType.OBJECT_GROUP_REACTIVATED,
        new ObjectGroupReactivated(groupKey, recordedChange(creation)));
  }

  @Override
  public void publishRenamed(UUID sourceId, String groupKey) {
    sender.send(
        sourceId, OpencopMessageType.OBJECT_GROUP_RENAMED, new ObjectGroupRenamed(groupKey));
  }

  private static ObjectGroupReactivated.Change recordedChange(ObjectGroupCreation creation) {
    return switch (creation) {
      case CREATE -> ObjectGroupReactivated.Change.CREATED;
      case REACTIVATE -> ObjectGroupReactivated.Change.REACTIVATED;
      case REPEAT -> ObjectGroupReactivated.Change.REPEATED;
    };
  }
}
