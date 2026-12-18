// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.usecase.integration.connection.extension;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.model.integration.connection.WriteScope;
import com.opencop.core.sdk.business.model.integration.connection.extension.ConnectionRecord;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExpectedRevision;
import com.opencop.core.sdk.business.model.integration.connection.extension.RecordLimits;
import com.opencop.core.sdk.business.model.integration.connection.extension.RecordScope;
import com.opencop.core.sdk.model.nudge.SocketReconciliationNudge;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.gateway.connection.NudgePublisher;
import com.opencop.core.sdk.ports.gateway.record.ConnectionRecordGateway;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionException;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionRecords;
import com.opencop.core.sdk.technical.gateway.db.connection.TransactionalGuardedConnectionWrites;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

class ConnectionRecordStoresTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
  private static final UUID USER_ID = UUID.fromString("00000000-0000-4000-8000-0000000000b1");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("0f7b8e7c-49b8-4d0e-8f43-4bb1b0f0a1c2");
  private static final UUID OTHER_INTEGRATION_ID =
      UUID.fromString("6c1f0f6e-0c38-4a5b-9c0e-3f4d2b8a7e91");
  private static final String EXTENSION_ID = "sync";
  private static final RecordScope SCOPE = new RecordScope(SOURCE_ID, INTEGRATION_ID, EXTENSION_ID);
  private static final String COLLECTION = "subscriptions";
  private static final String KEY = "alpha";
  private static final Map<String, Object> DOCUMENT = Map.of("role", "subscriber");
  private static final Instant AT = Instant.parse("2026-10-13T00:00:00Z");

  private final ConnectionRecordGateway records = mock(ConnectionRecordGateway.class);
  private final ConnectionWriteGuard guard = mock(ConnectionWriteGuard.class);
  private final NudgePublisher nudgePublisher = mock(NudgePublisher.class);
  private final WritableConnectionRecords store =
      new ConnectionRecordStores(
              records,
              new TransactionalGuardedConnectionWrites(
                  guard, new TransactionTemplate(mock(PlatformTransactionManager.class))),
              new RecordLimits(1_000, 2),
              nudgePublisher)
          .forScope(SCOPE, USER_ID, RefusedForTest::new);

  @Test
  void aWriteHoldsItsRecordsScopeBeforeReadingAndStoresTheNextRevisionAsTheWriter()
      throws Exception {
    givenHeld(Optional.of(new HeldConnection(false, INTEGRATION_ID)));
    when(records.find(SCOPE, COLLECTION, KEY)).thenReturn(Optional.of(stored(4)));
    when(records.save(SCOPE, COLLECTION, KEY, DOCUMENT, 5, USER_ID)).thenReturn(stored(5));

    var saved = store.put(COLLECTION, KEY, DOCUMENT, ExpectedRevision.of(4));

    assertThat(saved.revision()).isEqualTo(5);
    var order = inOrder(guard, records);
    order.verify(guard).hold(SOURCE_ID, WriteScope.records(EXTENSION_ID));
    order.verify(records).find(SCOPE, COLLECTION, KEY);
    order.verify(records).save(SCOPE, COLLECTION, KEY, DOCUMENT, 5, USER_ID);
    verify(records, never()).count(any());
  }

  /** Connect reconciles only when an on-connect action reads the extension that changed. */
  @Test
  void aStoredRecordNudgesConnectNamingItsExtension() throws Exception {
    givenHeld(Optional.of(new HeldConnection(false, INTEGRATION_ID)));
    when(records.find(SCOPE, COLLECTION, KEY)).thenReturn(Optional.empty());
    when(records.save(SCOPE, COLLECTION, KEY, DOCUMENT, 1, USER_ID)).thenReturn(stored(1));

    store.put(COLLECTION, KEY, DOCUMENT, ExpectedRevision.any());

    verify(nudgePublisher).publish(SocketReconciliationNudge.recordsChanged(EXTENSION_ID));
  }

  @Test
  void aNewRecordCountsAgainstTheLimit() {
    givenHeld(Optional.of(new HeldConnection(false, INTEGRATION_ID)));
    when(records.find(SCOPE, COLLECTION, KEY)).thenReturn(Optional.empty());
    when(records.count(SCOPE)).thenReturn(2L);

    assertThatThrownBy(() -> store.put(COLLECTION, KEY, DOCUMENT, ExpectedRevision.absent()))
        .isInstanceOf(ConnectionExtensionException.class);
    verify(records, never()).save(any(), anyString(), anyString(), any(), anyLong(), any());
    verifyNoInteractions(nudgePublisher);
  }

  @Test
  void aStaleRevisionWritesNothing() {
    givenHeld(Optional.of(new HeldConnection(false, INTEGRATION_ID)));
    when(records.find(SCOPE, COLLECTION, KEY)).thenReturn(Optional.of(stored(4)));

    assertThatThrownBy(() -> store.put(COLLECTION, KEY, DOCUMENT, ExpectedRevision.of(3)))
        .isInstanceOf(ConnectionExtensionException.class);
    verify(records, never()).save(any(), anyString(), anyString(), any(), anyLong(), any());
    verifyNoInteractions(nudgePublisher);
  }

  @Test
  void aConnectionDeletedSinceTheWriterStartedIsRefusedAsTheCallerAnswersIt() {
    givenHeld(Optional.of(new HeldConnection(true, INTEGRATION_ID)));

    assertThatThrownBy(() -> store.put(COLLECTION, KEY, DOCUMENT, ExpectedRevision.any()))
        .isInstanceOfSatisfying(
            RefusedForTest.class,
            refused -> assertThat(refused.reason).isEqualTo(ConnectionRefusal.DELETED));
    verify(records, never()).find(any(), anyString(), anyString());
  }

  /**
   * A connection moved to another integration since the writer started no longer keeps the
   * extension's records for it, so the write is refused before anything is read or stored.
   */
  @Test
  void aConnectionMovedToAnotherIntegrationSinceTheWriterStartedTakesNoWrite() {
    givenHeld(Optional.of(new HeldConnection(false, OTHER_INTEGRATION_ID)));

    assertThatThrownBy(() -> store.put(COLLECTION, KEY, DOCUMENT, ExpectedRevision.any()))
        .isInstanceOfSatisfying(
            RefusedForTest.class,
            refused -> assertThat(refused.reason).isEqualTo(ConnectionRefusal.REBOUND));
    verify(records, never()).find(any(), anyString(), anyString());
    verify(records, never()).save(any(), anyString(), anyString(), any(), anyLong(), any());
    verifyNoInteractions(nudgePublisher);
  }

  @Test
  void deletingAMissingRecordWithoutARevisionDoesNothing() throws Exception {
    givenHeld(Optional.of(new HeldConnection(false, INTEGRATION_ID)));
    when(records.find(SCOPE, COLLECTION, KEY)).thenReturn(Optional.empty());

    store.delete(COLLECTION, KEY, ExpectedRevision.any());

    verify(records, never()).delete(any(), anyString(), anyString());
    verifyNoInteractions(nudgePublisher);
  }

  @Test
  void deletingAtTheExpectedRevisionRemovesTheRecordAndNudgesConnect() throws Exception {
    givenHeld(Optional.of(new HeldConnection(false, INTEGRATION_ID)));
    when(records.find(SCOPE, COLLECTION, KEY)).thenReturn(Optional.of(stored(2)));

    store.delete(COLLECTION, KEY, ExpectedRevision.of(2));

    verify(records).delete(SCOPE, COLLECTION, KEY);
    verify(nudgePublisher).publish(SocketReconciliationNudge.recordsChanged(EXTENSION_ID));
  }

  @Test
  void readsStayWithinTheScope() {
    when(records.find(SCOPE, COLLECTION, KEY)).thenReturn(Optional.of(stored(1)));

    assertThat(store.get(COLLECTION, KEY)).contains(stored(1));
    store.list(COLLECTION);

    verify(records).list(SCOPE, COLLECTION);
    verifyNoInteractions(guard);
  }

  @Test
  void aBlankOrOverlongNameIsAnExtensionBug() {
    assertThatThrownBy(() -> store.get(" ", KEY)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(
            () ->
                store.get(COLLECTION, "k".repeat(ConnectionRecordStoreUsecase.MAX_NAME_LENGTH + 1)))
        .isInstanceOf(IllegalArgumentException.class);
  }

  private void givenHeld(Optional<HeldConnection> held) {
    when(guard.hold(SOURCE_ID, WriteScope.records(EXTENSION_ID))).thenReturn(held);
  }

  private static ConnectionRecord stored(long revision) {
    return new ConnectionRecord(COLLECTION, KEY, DOCUMENT, revision, AT, USER_ID, AT, USER_ID);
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
