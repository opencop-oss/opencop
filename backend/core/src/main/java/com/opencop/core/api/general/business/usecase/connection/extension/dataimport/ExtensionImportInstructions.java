// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension.dataimport;

import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;
import com.opencop.core.api.general.business.policy.connection.ConfinedWritePolicy;
import com.opencop.core.api.general.business.usecase.connection.extension.ExtensionFacilityProvider;
import com.opencop.core.api.general.ports.gateway.dataimport.ImportInstructionPublisher;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.model.dataimport.ImportInstruction;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.integration.connection.dataimport.ConnectionImportInstructions;
import java.util.Objects;
import java.util.UUID;

/**
 * Instructions about the connection's imports, as a managing extension's context lends them: sent
 * only while the connection is live and bound to the integration the extension was invoked for, and
 * while the host's write guard holds it, so archiving the connection or moving it to another
 * integration waits for an instruction being sent, and refuses the instructions after it.
 */
public final class ExtensionImportInstructions
    implements ExtensionFacilityProvider<ConnectionImportInstructions> {

  private static final String OPERATION = "instruct about connection imports";

  private final ImportInstructionPublisher publisher;
  private final GuardedConnectionWrites guardedWrites;

  public ExtensionImportInstructions(
      ImportInstructionPublisher publisher, GuardedConnectionWrites guardedWrites) {
    this.publisher = Objects.requireNonNull(publisher, "publisher");
    this.guardedWrites = Objects.requireNonNull(guardedWrites, "guardedWrites");
  }

  @Override
  public ConnectionImportInstructions lend(ExtensionScope scope) {
    var sourceId = scope.sourceId();
    var integration = scope.integration();
    return new ConnectionImportInstructions() {
      @Override
      public void hide(UUID importId) {
        send(sourceId, integration, ImportInstruction.hide(importId));
      }

      @Override
      public void forget(UUID importId) {
        send(sourceId, integration, ImportInstruction.forget(importId));
      }
    };
  }

  /**
   * Sends the instruction holding the connection: no write scope is held, as an instruction reads
   * nothing of the connection before it is sent.
   */
  private void send(
      UUID sourceId, IntegrationConnectionSchemaReference invoked, ImportInstruction instruction) {
    guardedWrites.<Void>holding(
        sourceId,
        held -> {
          ConfinedWritePolicy.assertGranted(held, invoked, OPERATION);
          publisher.publish(sourceId, instruction);
          return null;
        });
  }
}
