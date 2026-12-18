// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension.record;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.business.model.Caller;
import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionExceptionCodes;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.model.integration.connection.WriteScope;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExpectedRevision;
import com.opencop.core.sdk.business.model.integration.connection.extension.RecordLimits;
import com.opencop.core.sdk.business.usecase.integration.connection.extension.ConnectionRecordStores;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.model.connection.spec.transport.UdpConfig;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.gateway.connection.NudgePublisher;
import com.opencop.core.sdk.ports.gateway.record.ConnectionRecordGateway;
import com.opencop.core.sdk.technical.gateway.db.connection.TransactionalGuardedConnectionWrites;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

class ExtensionRecordStoresTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
  private static final UUID USER_ID = UUID.fromString("00000000-0000-4000-8000-0000000000b1");
  private static final IntegrationConnectionSchemaReference INTEGRATION =
      new IntegrationConnectionSchemaReference(
          UUID.fromString("0f7b8e7c-49b8-4d0e-8f43-4bb1b0f0a1c2"), 1);
  private static final String EXTENSION_ID = "sync";
  private static final String COLLECTION = "subscriptions";
  private static final String KEY = "alpha";
  private static final Map<String, Object> DOCUMENT = Map.of("role", "subscriber");

  private final ConnectionRecordGateway records = mock(ConnectionRecordGateway.class);
  private final ConnectionWriteGuard guard = mock(ConnectionWriteGuard.class);
  private final ExtensionRecordStores stores =
      new ExtensionRecordStores(
          new ConnectionRecordStores(
              records,
              new TransactionalGuardedConnectionWrites(
                  guard, new TransactionTemplate(mock(PlatformTransactionManager.class))),
              new RecordLimits(1_000, 10),
              mock(NudgePublisher.class)));

  @Test
  void aWriteToAConnectionDeletedSinceTheInvocationStartedIsRefusedAsAnArchivedDataSource() {
    givenHeld(Optional.of(new HeldConnection(true, INTEGRATION.integrationId())));
    var store = stores.lend(scope());

    assertThatThrownBy(() -> store.put(COLLECTION, KEY, DOCUMENT, ExpectedRevision.any()))
        .isInstanceOf(GlobalOpenCopException.class);
    verify(records, never()).find(any(), anyString(), anyString());
  }

  /**
   * A connection moved to another integration since the invocation started no longer offers the
   * extension.
   */
  @Test
  void aWriteToAConnectionMovedToAnotherIntegrationIsRefusedAsTheIntegrationUnavailable() {
    givenHeld(Optional.of(new HeldConnection(false, UUID.randomUUID())));
    var store = stores.lend(scope());

    assertThatThrownBy(() -> store.put(COLLECTION, KEY, DOCUMENT, ExpectedRevision.any()))
        .isInstanceOfSatisfying(
            GlobalOpenCopException.class,
            error -> {
              assertThat(error.getCode())
                  .isEqualTo(ConnectionExceptionCodes.INTEGRATION_UNAVAILABLE.code());
              assertThat(error.getHttpStatus()).isEqualTo(HttpStatus.CONFLICT);
            });
    verify(records, never()).find(any(), anyString(), anyString());
  }

  private static ExtensionScope scope() {
    return new ExtensionScope(
        SOURCE_ID,
        INTEGRATION,
        new Object(),
        new ConnectionSpec(new UdpConfig("remote.example", 4242, null)),
        ref -> null,
        EXTENSION_ID,
        new Caller(USER_ID, "Ada Lovelace", null, false));
  }

  private void givenHeld(Optional<HeldConnection> held) {
    when(guard.hold(SOURCE_ID, WriteScope.records(EXTENSION_ID))).thenReturn(held);
  }
}
