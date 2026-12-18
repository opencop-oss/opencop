// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension.dataimport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.business.model.Caller;
import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;
import com.opencop.core.api.general.ports.gateway.dataimport.ImportInstructionPublisher;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionExceptionCodes;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.connection.spec.transport.UdpConfig;
import com.opencop.core.sdk.model.dataimport.ImportInstruction;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.integration.connection.dataimport.ConnectionImportInstructions;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

/** Instructions about a connection's imports, sent only while it is held live and bound. */
class ExtensionImportInstructionsTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000f01");
  private static final UUID IMPORT_ID = UUID.fromString("00000000-0000-4000-8000-000000000f02");
  private static final IntegrationConnectionSchemaReference INTEGRATION =
      new IntegrationConnectionSchemaReference(
          UUID.fromString("00000000-0000-4000-8000-000000000f11"), 1);
  private static final String HELD = "held";
  private static final String PUBLISHED = "published";
  private static final String RELEASED = "released";

  /** How an archived data source refuses a write, whatever the operation. */
  private static final String ARCHIVED_REFUSAL = "Archived data source is read-only";

  private final ImportInstructionPublisher publisher = mock(ImportInstructionPublisher.class);
  private final GuardedConnectionWrites writes = mock(GuardedConnectionWrites.class);
  private final List<String> events = new ArrayList<>();
  private Optional<HeldConnection> held =
      Optional.of(new HeldConnection(false, INTEGRATION.integrationId()));
  private ConnectionImportInstructions imports;

  @BeforeEach
  void setUp() {
    when(writes.holding(eq(SOURCE_ID), any()))
        .thenAnswer(
            invocation -> {
              events.add(HELD);
              var published =
                  invocation.<Function<Optional<HeldConnection>, Object>>getArgument(1).apply(held);
              events.add(RELEASED);
              return published;
            });
    imports = new ExtensionImportInstructions(publisher, writes).lend(scope());
  }

  /** An extension instructs about its own connection's imports only, while holding it. */
  @Test
  void instructsAboutTheScopesConnectionWhileHoldingIt() {
    doAnswer(
            _ -> {
              events.add(PUBLISHED);
              return null;
            })
        .when(publisher)
        .publish(any(), any());

    imports.hide(IMPORT_ID);
    imports.forget(IMPORT_ID);

    var order = inOrder(publisher);
    order.verify(publisher).publish(SOURCE_ID, ImportInstruction.hide(IMPORT_ID));
    order.verify(publisher).publish(SOURCE_ID, ImportInstruction.forget(IMPORT_ID));
    assertThat(events).containsExactly(HELD, PUBLISHED, RELEASED, HELD, PUBLISHED, RELEASED);
  }

  @Test
  void anArchivedConnectionIsRefusedAsAnArchivedDataSourceAndNothingIsSent() {
    held = Optional.of(new HeldConnection(true, INTEGRATION.integrationId()));

    assertRefusedAsArchived(() -> imports.hide(IMPORT_ID));
    assertRefusedAsArchived(() -> imports.forget(IMPORT_ID));
    verifyNoInteractions(publisher);
  }

  @Test
  void aConnectionThatIsGoneIsRefusedAndNothingIsSent() {
    held = Optional.empty();

    assertRefusedAsArchived(() -> imports.hide(IMPORT_ID));
    verifyNoInteractions(publisher);
  }

  /**
   * A connection moved to another integration since the invocation started no longer offers the
   * extension, and its imports are no longer the extension's to act on.
   */
  @Test
  void aConnectionMovedToAnotherIntegrationIsRefusedAsTheIntegrationUnavailable() {
    held = Optional.of(new HeldConnection(false, UUID.randomUUID()));

    assertThatThrownBy(() -> imports.forget(IMPORT_ID))
        .isInstanceOfSatisfying(
            GlobalOpenCopException.class,
            error ->
                assertThat(error.getCode())
                    .isEqualTo(ConnectionExceptionCodes.INTEGRATION_UNAVAILABLE.code()));
    verifyNoInteractions(publisher);
  }

  /**
   * Refused as Core refuses any change to an archived data source: a lifecycle conflict, not the
   * integration's unavailability, which a connection moved to another integration gets.
   */
  private static void assertRefusedAsArchived(ThrowingCallable instruction) {
    assertThatThrownBy(instruction)
        .isExactlyInstanceOf(GlobalOpenCopException.class)
        .hasMessageStartingWith(ARCHIVED_REFUSAL)
        .satisfies(
            error ->
                assertThat(((GlobalOpenCopException) error).getHttpStatus())
                    .isEqualTo(HttpStatus.CONFLICT));
  }

  private static ExtensionScope scope() {
    return new ExtensionScope(
        SOURCE_ID,
        INTEGRATION,
        new Object(),
        new ConnectionSpec(new UdpConfig("remote.example", 4242, null)),
        ref -> null,
        "stored",
        new Caller(UUID.randomUUID(), "Ada Lovelace", null, false));
  }
}
