// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.gateway.dataimport;

import com.opencop.core.sdk.model.dataimport.ImportInstruction;
import java.util.UUID;

/**
 * Publishes an instruction about one of a source's imports, in order with the source's own
 * messages, for the processor to apply.
 */
public interface ImportInstructionPublisher {

  /** Publishes the instruction, returning once the broker acknowledged it. */
  void publish(UUID sourceId, ImportInstruction instruction);
}
