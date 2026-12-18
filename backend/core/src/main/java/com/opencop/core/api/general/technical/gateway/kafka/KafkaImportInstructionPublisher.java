// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.gateway.kafka;

import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.IMPORT_ID;

import com.opencop.core.api.general.ports.gateway.dataimport.ImportInstructionPublisher;
import com.opencop.core.sdk.model.dataimport.ImportInstruction;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopMessageType;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Queues Core's instructions about a source's imports for the processor, as Core's records about
 * the source.
 */
public class KafkaImportInstructionPublisher implements ImportInstructionPublisher {

  private static final Logger log = LoggerFactory.getLogger(KafkaImportInstructionPublisher.class);

  private final KafkaHostRecordSender sender;

  public KafkaImportInstructionPublisher(KafkaHostRecordSender sender) {
    this.sender = Objects.requireNonNull(sender, "sender");
  }

  /**
   * Carries the import's id in a header too, as an import's own records do, so a dead-lettered
   * instruction is found by its import; the processor reads its type first.
   */
  @Override
  public void publish(UUID sourceId, ImportInstruction instruction) {
    sender.send(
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
}
