// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.api.general.business.model.Caller;
import com.opencop.core.api.general.business.model.audit.AuditChange;
import com.opencop.core.api.general.business.model.audit.AuditEntry.EntityType;
import com.opencop.core.api.general.business.model.audit.AuditEntry.Operation;
import com.opencop.core.api.general.business.model.audit.AuditEvent;
import com.opencop.core.api.general.business.model.connection.ConnectionMetadata;
import com.opencop.core.api.general.business.model.objectgroup.ObjectGroupCreation;
import com.opencop.core.api.general.business.usecase.connection.DataSourceAuditProjection;
import com.opencop.core.api.general.ports.gateway.audit.AuditRecorder;
import com.opencop.core.api.general.ports.gateway.connection.ConnectionMetadataGateway;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupGateway;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupRecordPublisher;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.model.integration.connection.WriteScope;
import com.opencop.core.sdk.model.connection.add.TransportKind;
import com.opencop.core.sdk.model.datasource.AccessMode;
import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionException;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionObjectGroups;
import com.opencop.core.sdk.ports.integration.connection.extension.ExtensionFailure;
import com.opencop.core.sdk.technical.gateway.db.connection.TransactionalGuardedConnectionWrites;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

class ConnectionObjectGroupsUsecaseTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
  private static final UUID USER_ID = UUID.fromString("00000000-0000-4000-8000-0000000000b1");
  private static final Caller ACTOR = new Caller(USER_ID, "Ada Lovelace", null, false);
  private static final String CONNECTION_NAME = "connection";
  private static final IntegrationConnectionSchemaReference INTEGRATION =
      new IntegrationConnectionSchemaReference(
          UUID.fromString("0f7b8e7c-49b8-4d0e-8f43-4bb1b0f0a1c2"), 1);
  private static final UUID OTHER_INTEGRATION_ID =
      UUID.fromString("6c1f0f6e-0c38-4a5b-9c0e-3f4d2b8a7e91");
  private static final int MAX_GROUPS = 2;
  private static final String KEY = "group-alpha";
  private static final String NAME = "Group Alpha";
  private static final String NEW_NAME = "Renamed";
  private static final String NAME_WITH_LINE_BREAK = "Group\nAlpha";
  private static final UUID GROUP_ID = UUID.fromString("00000000-0000-4000-8000-0000000000c1");
  private static final ObjectGroup LOCKED =
      new ObjectGroup(GROUP_ID, KEY, NAME, ObjectGroupState.ACTIVE, true);
  private static final ObjectGroup RETIRED =
      new ObjectGroup(GROUP_ID, KEY, NAME, ObjectGroupState.RETIRED, true);

  private final ObjectGroupGateway groups = mock(ObjectGroupGateway.class);
  private final ConnectionWriteGuard guard = mock(ConnectionWriteGuard.class);
  private final ConnectionMetadataGateway connections = mock(ConnectionMetadataGateway.class);
  private final ObjectGroupRecordPublisher groupRecords = mock(ObjectGroupRecordPublisher.class);
  private final AuditRecorder auditRecorder = mock(AuditRecorder.class);
  private final PlatformTransactionManager transactionManager =
      mock(PlatformTransactionManager.class);
  private final DataSourceAuditProjection projection = new DataSourceAuditProjection();
  private final ConnectionObjectGroupsUsecase objectGroups =
      new ConnectionObjectGroupsUsecase(
          SOURCE_ID,
          INTEGRATION,
          ACTOR,
          groups,
          new TransactionalGuardedConnectionWrites(
              guard, new TransactionTemplate(transactionManager)),
          connections,
          MAX_GROUPS,
          groupRecords,
          auditRecorder,
          projection);

  /**
   * A new group's reactivation is queued too: a report of its key gone upstream that the processor
   * applies after the group exists must not retire it.
   */
  @Test
  void aCreateHoldsTheConnectionsGroupsCreatesTheGroupAsTheUserAndQueuesItsReactivation()
      throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.empty());
    when(groups.create(SOURCE_ID, KEY, NAME, true, USER_ID)).thenReturn(LOCKED);

    var created = objectGroups.createLockedGroup(KEY, NAME);

    assertThat(created).isEqualTo(LOCKED);
    var order = inOrder(guard, groups, groupRecords);
    order.verify(guard).hold(SOURCE_ID, WriteScope.OBJECT_GROUPS);
    order.verify(groups).find(SOURCE_ID, KEY);
    order.verify(groups).create(SOURCE_ID, KEY, NAME, true, USER_ID);
    order.verify(groupRecords).publishReactivated(SOURCE_ID, KEY, ObjectGroupCreation.CREATE);
  }

  @Test
  void aCreateOfARetiredGroupReactivatesItAsTheUserAndQueuesThatBeforeItCommits() throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(RETIRED));
    when(groups.reactivate(SOURCE_ID, KEY, USER_ID)).thenReturn(RETIRED);

    var reactivated = objectGroups.createLockedGroup(KEY, "Another name");

    assertThat(reactivated).isEqualTo(LOCKED);
    var order = inOrder(guard, groups, groupRecords, transactionManager);
    order.verify(guard).hold(SOURCE_ID, WriteScope.OBJECT_GROUPS);
    order.verify(groups).reactivate(SOURCE_ID, KEY, USER_ID);
    order.verify(groupRecords).publishReactivated(SOURCE_ID, KEY, ObjectGroupCreation.REACTIVATE);
    order.verify(transactionManager).commit(any());
    verify(groups, never()).create(any(), any(), any(), anyBoolean(), any());
    verify(groups, never()).count(any());
  }

  /** A deleted group's key stays recorded gone until the processor applies the deletion. */
  @Test
  void aCreateUnderAKeyStillRecordedGoneMakesANewGroupAndQueuesItsReactivation() throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.empty());
    when(groups.create(SOURCE_ID, KEY, NAME, true, USER_ID)).thenReturn(RETIRED);

    assertThat(objectGroups.createLockedGroup(KEY, NAME)).isEqualTo(LOCKED);
    var order = inOrder(groups, groupRecords);
    order.verify(groups).create(SOURCE_ID, KEY, NAME, true, USER_ID);
    order.verify(groupRecords).publishReactivated(SOURCE_ID, KEY, ObjectGroupCreation.CREATE);
  }

  /** The record is queued inside the held write, so a failure to queue it undoes the write. */
  @Test
  void aReactivationThatCannotBeQueuedFailsInsideTheHeldWrite() throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(RETIRED));
    when(groups.reactivate(SOURCE_ID, KEY, USER_ID)).thenReturn(RETIRED);
    doThrow(new IllegalStateException("kafka down"))
        .when(groupRecords)
        .publishReactivated(SOURCE_ID, KEY, ObjectGroupCreation.REACTIVATE);

    assertThatThrownBy(() -> objectGroups.createLockedGroup(KEY, NAME))
        .isInstanceOf(IllegalStateException.class);

    var order = inOrder(groups, groupRecords);
    order.verify(groups).reactivate(SOURCE_ID, KEY, USER_ID);
    order.verify(groupRecords).publishReactivated(SOURCE_ID, KEY, ObjectGroupCreation.REACTIVATE);
  }

  @Test
  void aCreateOfARetiredGroupWithTheOtherLockIsRefused() {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(RETIRED));

    assertRefused(
        () -> objectGroups.createUnlockedGroup(KEY, NAME),
        ExtensionFailure.CONFLICT,
        ConnectionObjectGroups.EXISTS);
    verify(groups, never()).reactivate(any(), any(), any());
    verifyNoInteractions(groupRecords);
  }

  @Test
  void anUnlockedCreateStoresTheGroupUnlocked() throws Exception {
    givenGranted();
    var unlocked = new ObjectGroup(GROUP_ID, KEY, NAME, ObjectGroupState.ACTIVE, false);
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.empty());
    when(groups.create(SOURCE_ID, KEY, NAME, false, USER_ID)).thenReturn(unlocked);

    assertThat(objectGroups.createUnlockedGroup(KEY, NAME)).isEqualTo(unlocked);
  }

  /**
   * A repeated create still queues the group's reactivation: a retirement the processor has yet to
   * apply, sent before the integration saw the group again upstream, must not leave it retired.
   */
  @Test
  void repeatingACreateReturnsTheGroupAsItIsAndQueuesItsReactivation() throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(LOCKED));

    var repeated = objectGroups.createLockedGroup(KEY, "Another name");

    assertThat(repeated).isEqualTo(LOCKED);
    verify(groups, never()).create(any(), any(), any(), anyBoolean(), any());
    verify(groups, never()).reactivate(any(), any(), any());
    verify(groupRecords).publishReactivated(SOURCE_ID, KEY, ObjectGroupCreation.REPEAT);
  }

  @Test
  void aRepeatedCreateWhoseReactivationCannotBeQueuedFails() {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(LOCKED));
    doThrow(new IllegalStateException("kafka down"))
        .when(groupRecords)
        .publishReactivated(SOURCE_ID, KEY, ObjectGroupCreation.REPEAT);

    assertThatThrownBy(() -> objectGroups.createLockedGroup(KEY, NAME))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void onlyACreateThatCreatesTheGroupIsLoggedWithTheUser() throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.empty(), Optional.of(LOCKED));
    when(groups.create(SOURCE_ID, KEY, NAME, true, USER_ID)).thenReturn(LOCKED);
    var logged =
        logsOf(
            () -> {
              objectGroups.createLockedGroup(KEY, NAME);
              objectGroups.createLockedGroup(KEY, NAME);
            });

    assertThat(logged)
        .singleElement()
        .satisfies(
            event -> {
              assertThat(event.getLevel()).isEqualTo(Level.INFO);
              assertThat(event.getFormattedMessage())
                  .contains(KEY, SOURCE_ID.toString(), "created locked", USER_ID.toString());
            });
  }

  @Test
  void aReactivationIsLoggedAsSuchWithTheUser() throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(RETIRED));
    when(groups.reactivate(SOURCE_ID, KEY, USER_ID)).thenReturn(RETIRED);
    var logged = logsOf(() -> objectGroups.createLockedGroup(KEY, NAME));

    assertThat(logged)
        .singleElement()
        .satisfies(
            event ->
                assertThat(event.getFormattedMessage())
                    .contains(KEY, "reactivated locked", USER_ID.toString()));
  }

  @Test
  void aCreateWithTheOtherLockIsRefused() {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(LOCKED));

    assertRefused(
        () -> objectGroups.createUnlockedGroup(KEY, NAME),
        ExtensionFailure.CONFLICT,
        ConnectionObjectGroups.EXISTS);
  }

  @Test
  void aCreateBeyondTheLimitIsRefused() {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.empty());
    when(groups.count(SOURCE_ID)).thenReturn((long) MAX_GROUPS);

    assertRefused(
        () -> objectGroups.createLockedGroup(KEY, NAME),
        ExtensionFailure.CONFLICT,
        ConnectionObjectGroups.LIMIT_EXCEEDED);
    verify(groups, never()).create(any(), any(), any(), anyBoolean(), any());
  }

  @Test
  void anInvalidKeyOrNameIsRefusedBeforeTheConnectionIsLocked() {
    assertRefused(
        () -> objectGroups.createLockedGroup(" ", NAME),
        ExtensionFailure.BAD_REQUEST,
        ConnectionObjectGroups.INVALID);
    assertRefused(
        () -> objectGroups.renameGroup(KEY, "x".repeat(ConnectionObjectGroups.MAX_NAME_LENGTH + 1)),
        ExtensionFailure.BAD_REQUEST,
        ConnectionObjectGroups.INVALID);
    verifyNoInteractions(connections, groups);
  }

  /** A name is shown to people, so no create or rename may give a group a control character. */
  @Test
  void aNameWithAControlCharacterIsRefusedBeforeTheConnectionIsLocked() {
    for (ThrowingCall call :
        List.<ThrowingCall>of(
            () -> objectGroups.createLockedGroup(KEY, NAME_WITH_LINE_BREAK),
            () -> objectGroups.createUnlockedGroup(KEY, NAME_WITH_LINE_BREAK),
            () -> objectGroups.renameGroup(KEY, NAME_WITH_LINE_BREAK))) {
      assertRefused(call, ExtensionFailure.BAD_REQUEST, ConnectionObjectGroups.INVALID);
    }
    verifyNoInteractions(connections, groups);
  }

  @Test
  void aRenameStoresTheNewNameAsTheUserAndQueuesTheRenameBeforeItCommits() throws Exception {
    givenGranted();
    var renamed = new ObjectGroup(GROUP_ID, KEY, NEW_NAME, ObjectGroupState.ACTIVE, true);
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(LOCKED));
    when(groups.rename(SOURCE_ID, KEY, NEW_NAME, USER_ID)).thenReturn(renamed);

    assertThat(objectGroups.renameGroup(KEY, NEW_NAME)).isEqualTo(renamed);

    var order = inOrder(guard, groups, groupRecords, transactionManager);
    order.verify(guard).hold(SOURCE_ID, WriteScope.OBJECT_GROUPS);
    order.verify(groups).rename(SOURCE_ID, KEY, NEW_NAME, USER_ID);
    order.verify(groupRecords).publishRenamed(SOURCE_ID, KEY);
    order.verify(transactionManager).commit(any());
  }

  @Test
  void renamingToTheSameNameChangesNothingAndQueuesNothing() throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(LOCKED));

    assertThat(objectGroups.renameGroup(KEY, NAME)).isEqualTo(LOCKED);
    verify(groups, never()).rename(any(), anyString(), anyString(), any());
    verify(groupRecords, never()).publishRenamed(any(), anyString());
  }

  /**
   * The rename is queued inside the held write after its entry, so a failure to queue it fails the
   * write and its transaction takes the new name and the entry back.
   */
  @Test
  void aRenameThatCannotBeQueuedFailsAfterItsEntryInTheSameWrite() throws Exception {
    givenGranted();
    var renamed = new ObjectGroup(GROUP_ID, KEY, NEW_NAME, ObjectGroupState.ACTIVE, true);
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(LOCKED));
    when(groups.rename(SOURCE_ID, KEY, NEW_NAME, USER_ID)).thenReturn(renamed);
    doThrow(new IllegalStateException("kafka down"))
        .when(groupRecords)
        .publishRenamed(SOURCE_ID, KEY);

    assertThatThrownBy(() -> objectGroups.renameGroup(KEY, NEW_NAME))
        .isInstanceOf(IllegalStateException.class);

    var order = inOrder(guard, groups, auditRecorder, groupRecords);
    order.verify(guard).hold(SOURCE_ID, WriteScope.OBJECT_GROUPS);
    order.verify(groups).rename(SOURCE_ID, KEY, NEW_NAME, USER_ID);
    order.verify(auditRecorder).record(audited(projection.objectGroupRenamed(LOCKED, renamed)));
    order.verify(groupRecords).publishRenamed(SOURCE_ID, KEY);
  }

  @Test
  void renamingAMissingGroupIsNotFound() {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.empty());

    assertRefused(
        () -> objectGroups.renameGroup(KEY, NAME),
        ExtensionFailure.NOT_FOUND,
        ConnectionObjectGroups.NOT_FOUND);
  }

  @Test
  void aConnectionArchivedOrMovedToAnotherIntegrationTakesNoChange() {
    givenArchived();
    assertThatThrownBy(() -> objectGroups.createLockedGroup(KEY, NAME))
        .isInstanceOf(GlobalOpenCopException.class);

    givenMovedToAnotherIntegration();
    assertThatThrownBy(() -> objectGroups.renameGroup(KEY, NAME))
        .isInstanceOf(GlobalOpenCopException.class);

    verifyNoInteractions(groups);
  }

  @Test
  void aDeleteMarksTheGroupDeletedAsTheActorAndQueuesTheDeletionBeforeItCommits() throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(LOCKED));

    objectGroups.deleteGroup(KEY);

    var order = inOrder(guard, groups, groupRecords, transactionManager);
    order.verify(guard).hold(SOURCE_ID, WriteScope.OBJECT_GROUPS);
    order.verify(groups).delete(SOURCE_ID, KEY, USER_ID);
    order.verify(groupRecords).publishDeleted(SOURCE_ID, KEY, true);
    order.verify(transactionManager).commit(any());
  }

  /** The deletion is queued inside the held write, so a failure to queue it undoes the delete. */
  @Test
  void aDeleteWhoseDeletionCannotBeQueuedFailsInsideTheHeldWrite() throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(LOCKED));
    doThrow(new IllegalStateException("kafka down"))
        .when(groupRecords)
        .publishDeleted(SOURCE_ID, KEY, true);

    assertThatThrownBy(() -> objectGroups.deleteGroup(KEY))
        .isInstanceOf(IllegalStateException.class);

    var order = inOrder(groups, groupRecords);
    order.verify(groups).delete(SOURCE_ID, KEY, USER_ID);
    order.verify(groupRecords).publishDeleted(SOURCE_ID, KEY, true);
  }

  /** A delete that was undone or failed to commit is repeated, finding the group gone or there. */
  @Test
  void deletingAMissingGroupQueuesTheDeletionAgain() throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.empty());

    objectGroups.deleteGroup(KEY);

    verify(groups, never()).delete(any(), any(), any());
    verify(groupRecords).publishDeleted(SOURCE_ID, KEY, false);
  }

  @Test
  void aDeleteRefusedByTheConnectionQueuesNothing() {
    givenArchived();

    assertThatThrownBy(() -> objectGroups.deleteGroup(KEY))
        .isInstanceOf(GlobalOpenCopException.class);
    verifyNoInteractions(groups, groupRecords);
  }

  @Test
  void aCreateIsAuditedOnTheDataSourceAsTheActingUser() throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.empty());
    when(groups.create(SOURCE_ID, KEY, NAME, true, USER_ID)).thenReturn(LOCKED);

    objectGroups.createLockedGroup(KEY, NAME);

    var order = inOrder(auditRecorder, groupRecords);
    order.verify(auditRecorder).record(audited(projection.objectGroupCreated(LOCKED)));
    order.verify(groupRecords).publishReactivated(SOURCE_ID, KEY, ObjectGroupCreation.CREATE);
  }

  @Test
  void aReactivationIsAuditedAsSuch() throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(RETIRED));
    when(groups.reactivate(SOURCE_ID, KEY, USER_ID)).thenReturn(RETIRED);

    objectGroups.createLockedGroup(KEY, NAME);

    verify(auditRecorder).record(audited(projection.objectGroupReactivated(LOCKED)));
  }

  @Test
  void aRenameIsAuditedWithTheNameItMovedFrom() throws Exception {
    givenGranted();
    var renamed = new ObjectGroup(GROUP_ID, KEY, NEW_NAME, ObjectGroupState.ACTIVE, true);
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(LOCKED));
    when(groups.rename(SOURCE_ID, KEY, NEW_NAME, USER_ID)).thenReturn(renamed);

    objectGroups.renameGroup(KEY, NEW_NAME);

    verify(auditRecorder).record(audited(projection.objectGroupRenamed(LOCKED, renamed)));
  }

  @Test
  void aDeleteIsAuditedBeforeItsDeletionIsQueued() throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(LOCKED));

    objectGroups.deleteGroup(KEY);

    var order = inOrder(auditRecorder, groupRecords);
    order.verify(auditRecorder).record(audited(projection.objectGroupDeleted(LOCKED)));
    order.verify(groupRecords).publishDeleted(SOURCE_ID, KEY, true);
  }

  /** Only a change is audited: repeats, unchanged names and missing groups record nothing. */
  @Test
  void aWriteThatChangesNothingIsNotAudited() throws Exception {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(LOCKED));
    objectGroups.createLockedGroup(KEY, NAME);
    objectGroups.renameGroup(KEY, NAME);
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.empty());
    objectGroups.deleteGroup(KEY);

    verifyNoInteractions(auditRecorder);
  }

  /**
   * The entry is written in the held write before the record is queued, so a failure to queue fails
   * the write and its transaction takes the entry back with the change.
   */
  @Test
  void aDeleteWhoseDeletionCannotBeQueuedFailsAfterItsEntryInTheSameWrite() {
    givenGranted();
    when(groups.find(SOURCE_ID, KEY)).thenReturn(Optional.of(LOCKED));
    doThrow(new IllegalStateException("kafka down"))
        .when(groupRecords)
        .publishDeleted(SOURCE_ID, KEY, true);

    assertThatThrownBy(() -> objectGroups.deleteGroup(KEY))
        .isInstanceOf(IllegalStateException.class);
    var order = inOrder(guard, auditRecorder, groupRecords);
    order.verify(guard).hold(SOURCE_ID, WriteScope.OBJECT_GROUPS);
    order.verify(auditRecorder).record(audited(projection.objectGroupDeleted(LOCKED)));
    order.verify(groupRecords).publishDeleted(SOURCE_ID, KEY, true);
  }

  @Test
  void listingReadsTheConnectionsGroups() {
    when(groups.list(SOURCE_ID)).thenReturn(List.of(LOCKED));

    assertThat(objectGroups.listGroups()).containsExactly(LOCKED);
  }

  @Test
  void theLimitIsTheConfiguredCapWithoutReadingTheGroups() {
    assertThat(objectGroups.limit()).isEqualTo(MAX_GROUPS);
    verifyNoInteractions(groups);
  }

  private static void assertRefused(ThrowingCall call, ExtensionFailure failure, String code) {
    assertThatThrownBy(call::run)
        .isInstanceOfSatisfying(
            ConnectionExtensionException.class,
            refused -> {
              assertThat(refused.failure()).isEqualTo(failure);
              assertThat(refused.code()).contains(code);
            });
  }

  /** What the use case logs at INFO while the call runs. */
  private static List<ILoggingEvent> logsOf(ThrowingCall call) throws Exception {
    var logger = (Logger) LoggerFactory.getLogger(ConnectionObjectGroupsUsecase.class);
    var previousLevel = logger.getLevel();
    var appender = new ListAppender<ILoggingEvent>();
    appender.start();
    logger.setLevel(Level.INFO);
    logger.addAppender(appender);
    try {
      call.run();
    } finally {
      logger.detachAppender(appender);
      logger.setLevel(previousLevel);
    }
    return appender.list;
  }

  @FunctionalInterface
  private interface ThrowingCall {
    void run() throws Exception;
  }

  /** A live connection, bound to the integration, whose groups the write holds. */
  private void givenGranted() {
    when(guard.hold(SOURCE_ID, WriteScope.OBJECT_GROUPS))
        .thenReturn(Optional.of(new HeldConnection(false, INTEGRATION.integrationId())));
    when(connections.findById(SOURCE_ID))
        .thenReturn(
            new ConnectionMetadata(
                SOURCE_ID,
                CONNECTION_NAME,
                null,
                TransportKind.TCP,
                AccessMode.READ,
                true,
                null,
                true,
                INTEGRATION));
  }

  private void givenArchived() {
    when(guard.hold(SOURCE_ID, WriteScope.OBJECT_GROUPS))
        .thenReturn(Optional.of(new HeldConnection(true, INTEGRATION.integrationId())));
  }

  private void givenMovedToAnotherIntegration() {
    when(guard.hold(SOURCE_ID, WriteScope.OBJECT_GROUPS))
        .thenReturn(Optional.of(new HeldConnection(false, OTHER_INTEGRATION_ID)));
  }

  /** The entry the use case writes for a change of the data source's groups. */
  private static AuditEvent audited(AuditChange change) {
    return new AuditEvent(
        EntityType.DATA_SOURCE,
        SOURCE_ID,
        CONNECTION_NAME,
        Operation.OBJECT_GROUPS_CHANGED,
        ACTOR,
        change,
        AuditEvent.CURRENT_CHANGE_VERSION);
  }
}
