// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension.secret;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.ports.gateway.connection.extension.ExtensionSecretGateway;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionExceptionCodes;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.technical.gateway.db.connection.TransactionalGuardedConnectionWrites;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

class ExtensionSecretEntryUsecaseTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("0f7b8e7c-49b8-4d0e-8f43-4bb1b0f0a1c2");
  private static final IntegrationConnectionSchemaReference INTEGRATION =
      new IntegrationConnectionSchemaReference(INTEGRATION_ID, 1);
  private static final UUID OTHER_INTEGRATION_ID =
      UUID.fromString("6c1f0f6e-0c38-4a5b-9c0e-3f4d2b8a7e91");
  private static final String EXTENSION_ID = "data-sync";
  private static final Map<String, String> SECRETS = Map.of("mission.alpha.password", "secret");

  private final ExtensionSecretGateway gateway = mock(ExtensionSecretGateway.class);
  private final ConnectionWriteGuard guard = mock(ConnectionWriteGuard.class);
  private final GuardedConnectionWrites writes =
      new TransactionalGuardedConnectionWrites(
          guard, new TransactionTemplate(mock(PlatformTransactionManager.class)));

  @Test
  void readsAndReplacesTheEntryOfItsOwnConnectionAndExtension() {
    givenHeld(Optional.of(new HeldConnection(false, INTEGRATION_ID)));
    when(gateway.read(SOURCE_ID, INTEGRATION_ID, EXTENSION_ID)).thenReturn(SECRETS);
    var entry = writable();

    assertThat(entry.read()).isEqualTo(SECRETS);
    entry.replace(SECRETS);

    verify(gateway).replace(SOURCE_ID, INTEGRATION_ID, EXTENSION_ID, SECRETS);
  }

  @Test
  void replacingWithNothingDeletesTheEntry() {
    givenHeld(Optional.of(new HeldConnection(false, INTEGRATION_ID)));
    var entry = writable();

    entry.replace(Map.of());

    verify(gateway).delete(SOURCE_ID, INTEGRATION_ID, EXTENSION_ID);
    verify(gateway, never()).replace(SOURCE_ID, INTEGRATION_ID, EXTENSION_ID, Map.of());
  }

  @Test
  void aSecretWithoutKeyOrValueIsAnExtensionBug() {
    var entry = writable();
    var withoutValue = new HashMap<String, String>();
    withoutValue.put("token", null);

    assertThatThrownBy(() -> entry.replace(Map.of(" ", "value")))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> entry.replace(withoutValue))
        .isInstanceOf(IllegalArgumentException.class);
    verifyNoInteractions(gateway);
  }

  /**
   * Deleting the connection waits for the writes holding it, so a write holding it lands before the
   * deletion and is deleted with the connection's other entries.
   */
  @Test
  void aWriteHoldsTheConnectionThroughTheWriteGuardWhileItWrites() {
    givenHeld(Optional.of(new HeldConnection(false, INTEGRATION_ID)));

    writable().replace(SECRETS);

    var order = inOrder(guard, gateway);
    order.verify(guard).hold(SOURCE_ID);
    order.verify(gateway).replace(SOURCE_ID, INTEGRATION_ID, EXTENSION_ID, SECRETS);
  }

  /**
   * An invocation still running once its connection is deleted writes nothing, so its entry is not
   * recreated after the deletion removed it.
   */
  @Test
  void aWriteAfterTheConnectionWasDeletedIsRefused() {
    givenHeld(Optional.of(new HeldConnection(true, INTEGRATION_ID)));
    var entry = writable();

    assertThatThrownBy(() -> entry.replace(SECRETS)).isInstanceOf(GlobalOpenCopException.class);
    assertThatThrownBy(entry::delete).isInstanceOf(GlobalOpenCopException.class);
    verify(gateway, never()).replace(any(), any(), any(), any());
    verify(gateway, never()).delete(any(), any(), any());
  }

  /**
   * A write after the connection moved to another integration would land where the move's cleanup
   * already ran, and stay there, so it is refused.
   */
  @Test
  void aWriteAfterTheConnectionMovedToAnotherIntegrationIsRefused() {
    givenHeld(Optional.of(new HeldConnection(false, OTHER_INTEGRATION_ID)));
    var entry = writable();

    assertThatThrownBy(() -> entry.replace(SECRETS))
        .isInstanceOfSatisfying(
            GlobalOpenCopException.class,
            error ->
                assertThat(error.getCode())
                    .isEqualTo(ConnectionExceptionCodes.INTEGRATION_UNAVAILABLE.code()));
    verify(gateway, never()).replace(any(), any(), any(), any());
  }

  /** Its delete hooks read it once the deletion is final, before the entry itself is deleted. */
  @Test
  void aDeletedConnectionsEntryCanStillBeRead() {
    givenHeld(Optional.of(new HeldConnection(true, INTEGRATION_ID)));
    when(gateway.read(SOURCE_ID, INTEGRATION_ID, EXTENSION_ID)).thenReturn(SECRETS);

    assertThat(writable().read()).isEqualTo(SECRETS);
  }

  private ExtensionSecretEntryUsecase writable() {
    return new ExtensionSecretEntryUsecase(SOURCE_ID, INTEGRATION, EXTENSION_ID, gateway, writes);
  }

  private void givenHeld(Optional<HeldConnection> held) {
    when(guard.hold(SOURCE_ID)).thenReturn(held);
  }
}
