// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.usecase.integration.connection;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.model.integration.connection.WriteScope;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionException;
import com.opencop.core.sdk.ports.integration.connection.extension.ExtensionFailure;
import com.opencop.core.sdk.technical.gateway.db.connection.TransactionalGuardedConnectionWrites;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

class ConfinedWritesTest {

  private static final UUID SOURCE_ID = UUID.fromString("3d6c1a52-8f0e-4b7a-9c21-5e4f7a8b9c0d");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("0f7b8e7c-49b8-4d0e-8f43-4bb1b0f0a1c2");
  private static final UUID OTHER_INTEGRATION_ID =
      UUID.fromString("6c1f0f6e-0c38-4a5b-9c0e-3f4d2b8a7e91");
  private static final WriteScope SCOPE = WriteScope.records("sync");

  private final ConnectionWriteGuard guard = mock(ConnectionWriteGuard.class);
  private final PlatformTransactionManager transactions = mock(PlatformTransactionManager.class);
  private final ConfinedWrites confined =
      new ConfinedWrites(
          new TransactionalGuardedConnectionWrites(guard, new TransactionTemplate(transactions)),
          SOURCE_ID,
          INTEGRATION_ID,
          SCOPE,
          RefusedForTest::new);
  private final AtomicBoolean ran = new AtomicBoolean();

  @Test
  void aWriteToTheLiveConnectionOfItsIntegrationRunsHoldingItsScopeAndCommits() throws Exception {
    givenHeld(Optional.of(new HeldConnection(false, INTEGRATION_ID)));

    assertThat(confined.holding(() -> "written")).isEqualTo("written");
    verify(guard).hold(SOURCE_ID, SCOPE);
    verify(transactions).commit(any());
  }

  @Test
  void aWriteToADeletedConnectionIsRefusedAsTheCallerAnswersItWithoutRunning() {
    givenHeld(Optional.empty());

    assertRefused(ConnectionRefusal.DELETED);
  }

  @Test
  void aWriteToAConnectionMovedToAnotherIntegrationIsRefusedWithoutRunning() {
    givenHeld(Optional.of(new HeldConnection(false, OTHER_INTEGRATION_ID)));

    assertRefused(ConnectionRefusal.REBOUND);
  }

  @Test
  void aWritesOwnRefusalRollsBackAndComesOutAsItself() {
    givenHeld(Optional.of(new HeldConnection(false, INTEGRATION_ID)));
    var stale = new ConnectionExtensionException(ExtensionFailure.CONFLICT, "Stale revision");

    assertThatThrownBy(
            () ->
                confined.holding(
                    () -> {
                      throw stale;
                    }))
        .isSameAs(stale);
    verify(transactions).rollback(any());
    verify(transactions, never()).commit(any());
  }

  private void assertRefused(ConnectionRefusal reason) {
    assertThatThrownBy(
            () ->
                confined.holding(
                    () -> {
                      ran.set(true);
                      return null;
                    }))
        .isInstanceOfSatisfying(
            RefusedForTest.class, refused -> assertThat(refused.reason).isEqualTo(reason));
    assertThat(ran).isFalse();
    verify(transactions).rollback(any());
  }

  private void givenHeld(Optional<HeldConnection> held) {
    when(guard.hold(SOURCE_ID, SCOPE)).thenReturn(held);
  }

  /** How this test's caller answers a write the host refused. */
  private static final class RefusedForTest extends RuntimeException {

    private final ConnectionRefusal reason;

    private RefusedForTest(ConnectionRefusal reason) {
      super(reason.name());
      this.reason = reason;
    }
  }
}
