// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupOperation;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.core.sdk.ports.gateway.cache.CachePublisher;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.processor.business.model.objectgroup.GroupRowChanges;
import com.opencop.processor.business.model.objectgroup.GroupWideChange;
import com.opencop.processor.business.model.objectgroup.HeldObjectGroup;
import com.opencop.processor.business.model.objectgroup.MembershipChange;
import com.opencop.processor.business.model.objectgroup.MembershipChanges;
import com.opencop.processor.business.model.objectgroup.ObjectGroupHostRecord;
import com.opencop.processor.business.model.objectgroup.RecordedStep;
import com.opencop.processor.business.model.objectgroup.RecordedSteps;
import com.opencop.processor.business.model.objectgroup.ReportedGroupChanges;
import com.opencop.processor.ports.gateway.objectgroup.ObjectGroupMembershipStore;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

class GroupChangeRecorderTest {

  private static final UUID SOURCE = UUID.fromString("5d0c2b6e-1f3a-4b7c-9d8e-0a1b2c3d4e5f");
  private static final UUID OTHER_SOURCE = UUID.fromString("5d0c2b6e-1f3a-4b7c-9d8e-0a1b2c3d4e70");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("4de74721-1dcc-4ce4-8124-c82a284f3a62");
  private static final UUID OTHER_INTEGRATION_ID =
      UUID.fromString("6c1f0f6e-0c38-4a5b-9c0e-3f4d2b8a7e91");
  private static final String OBJECT_ID = "OBJECT-1";
  private static final String ALPHA = "group-alpha";
  private static final String BRAVO = "group-bravo";
  private static final String UNHELD = "unheld";

  private static final HeldObjectGroup HELD_ALPHA =
      new HeldObjectGroup(
          SOURCE,
          UUID.fromString("5d0c2b6e-1f3a-4b7c-9d8e-0a1b2c3d4e60"),
          ALPHA,
          "Alpha",
          true,
          ObjectGroupState.ACTIVE);

  private final ObjectGroupMembershipStore store = mock(ObjectGroupMembershipStore.class);

  @SuppressWarnings("unchecked")
  private final CachePublisher<ObjectGroupAnnouncement> publisher = mock(CachePublisher.class);

  private final GroupChangeRecorder recorder = new GroupChangeRecorder(store, publisher);
  private final Map<UUID, Optional<HeldConnection>> held = new HashMap<>();
  private final List<List<MembershipChanges>> recorded = new ArrayList<>();
  private RecordedSteps result = recorded();

  /**
   * The store holds each source as live and bound to the integration unless a test says otherwise,
   * keeps the steps it is asked to record, and reports the group-wide changes a test gives.
   */
  @BeforeEach
  void storeHoldsEachSourceAsTheTestSays() {
    when(store.recordSteps(any(), any()))
        .thenAnswer(
            invocation -> {
              Set<UUID> sources = invocation.getArgument(0);
              ObjectGroupMembershipStore.BatchSteps steps = invocation.getArgument(1);
              var asHeld = new HashMap<UUID, Optional<HeldConnection>>();
              sources.forEach(
                  source ->
                      asHeld.put(
                          source,
                          held.getOrDefault(
                              source, Optional.of(new HeldConnection(false, INTEGRATION_ID)))));
              recorded.add(steps.given(asHeld));
              return result;
            });
  }

  @Test
  void recordsTheBatchsNetChangesTogether() {
    recorder.recordBatch(
        List.of(
            reported(GroupChange.join(OBJECT_ID, ALPHA), GroupChange.join(OBJECT_ID, BRAVO)),
            reported(GroupChange.retire(ALPHA)),
            new ObjectGroupHostRecord(SOURCE, BRAVO, ObjectGroupHostRecord.Kind.DELETED)));

    assertThat(recorded)
        .containsExactly(
            List.of(
                new MembershipChanges(
                    List.of(
                        new GroupWideChange(SOURCE, ALPHA, true, false, true),
                        new GroupWideChange(
                            SOURCE,
                            BRAVO,
                            true,
                            Set.of(),
                            true,
                            false,
                            GroupRowChanges.NONE.withDeleted(),
                            false)),
                    Map.of())));
  }

  /** A reactivation after a join to its group is recorded as a later step of the same batch. */
  @Test
  void recordsAReactivationAfterAJoinToItsGroupAsALaterStep() {
    recorder.recordBatch(
        List.of(
            reported(GroupChange.join(OBJECT_ID, ALPHA)),
            new ObjectGroupHostRecord(SOURCE, ALPHA, ObjectGroupHostRecord.Kind.REACTIVATED)));

    assertThat(recorded)
        .containsExactly(
            List.of(
                new MembershipChanges(
                    List.of(), Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA)))),
                new MembershipChanges(
                    List.of(new GroupWideChange(SOURCE, ALPHA, false, true, false)), Map.of())));
  }

  @Test
  void aBatchWithoutGroupChangesTouchesNoMemberships() {
    recorder.recordBatch(List.of());
    recorder.recordBatch(List.of(reported()));

    verifyNoInteractions(store);
  }

  /**
   * Archiving ended the source's memberships: its records still in flight must not bring them back.
   */
  @Test
  void theChangesOfASourceArchivedMeanwhileAreDroppedWithoutFailingTheBatch() {
    held.put(SOURCE, Optional.of(new HeldConnection(true, INTEGRATION_ID)));

    recorder.recordBatch(
        List.of(
            reported(GroupChange.join(OBJECT_ID, ALPHA)),
            new ObjectGroupHostRecord(SOURCE, BRAVO, ObjectGroupHostRecord.Kind.DELETED)));

    assertThat(recorded).containsExactly(List.of());
  }

  @Test
  void theChangesOfASourceThatIsGoneAreDropped() {
    held.put(SOURCE, Optional.empty());

    recorder.recordBatch(List.of(reported(GroupChange.join(OBJECT_ID, ALPHA))));

    assertThat(recorded).containsExactly(List.of());
  }

  /**
   * Moving the source to another integration ended its memberships: what the integration it left
   * still reports is dropped, while Core's own records of the source's groups still apply.
   */
  @Test
  void reportsOfAnIntegrationTheSourceLeftAreDroppedButCoresRecordsApply() {
    held.put(SOURCE, Optional.of(new HeldConnection(false, OTHER_INTEGRATION_ID)));

    recorder.recordBatch(
        List.of(
            reported(GroupChange.join(OBJECT_ID, ALPHA)),
            new ObjectGroupHostRecord(SOURCE, BRAVO, ObjectGroupHostRecord.Kind.DELETED)));

    assertThat(recorded)
        .containsExactly(
            List.of(
                new MembershipChanges(
                    List.of(
                        new GroupWideChange(
                            SOURCE,
                            BRAVO,
                            true,
                            Set.of(),
                            true,
                            false,
                            GroupRowChanges.NONE.withDeleted(),
                            false)),
                    Map.of())));
  }

  /** A report published before reports named their integration needs only a live source. */
  @Test
  void aReportNamingNoIntegrationIsRecordedWhileTheSourceIsLive() {
    held.put(SOURCE, Optional.of(new HeldConnection(false, OTHER_INTEGRATION_ID)));

    recorder.recordBatch(
        List.of(
            new ReportedGroupChanges(SOURCE, null, List.of(GroupChange.join(OBJECT_ID, ALPHA)))));

    assertThat(recorded)
        .containsExactly(
            List.of(
                new MembershipChanges(
                    List.of(), Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA))))));
  }

  /**
   * Every create reports a reactivation, so one of a group never recorded gone changes nothing and
   * must not read as a reactivation in the log.
   */
  @Test
  void aCreateThatForgotNothingLogsNothingAtInfo() {
    result = recorded(new GroupWideChange(SOURCE, ALPHA, false, false, false));
    var appender = attachAppender();
    try {
      recorder.recordBatch(
          List.of(
              new ObjectGroupHostRecord(SOURCE, ALPHA, ObjectGroupHostRecord.Kind.REACTIVATED)));

      assertThat(appender.list).noneMatch(event -> event.getLevel() == Level.INFO);
    } finally {
      detachAppender(appender);
    }
  }

  @Test
  void aGroupTheStoreForgotOrRecordedGoneIsLoggedAsSuch() {
    result =
        recorded(
            new GroupWideChange(SOURCE, ALPHA, false, true, false),
            new GroupWideChange(SOURCE, BRAVO, true, false, true));
    var appender = attachAppender();
    try {
      recorder.recordBatch(
          List.of(
              new ObjectGroupHostRecord(SOURCE, ALPHA, ObjectGroupHostRecord.Kind.REACTIVATED),
              reported(GroupChange.retire(BRAVO))));

      assertThat(appender.list)
          .filteredOn(event -> event.getLevel() == Level.INFO)
          .extracting(ILoggingEvent::getFormattedMessage)
          .containsExactly(
              "Object Group " + ALPHA + " of source " + SOURCE + ": forgot it was gone upstream",
              "Object Group "
                  + BRAVO
                  + " of source "
                  + SOURCE
                  + ": ended its memberships, then recorded it gone upstream");
    } finally {
      detachAppender(appender);
    }
  }

  /**
   * A change to the group's own row takes a revision and is announced, so it is logged, though it
   * changed no membership: a new group, a deletion that ended the memberships, a rename.
   */
  @Test
  void whatHappenedToAGroupsRowIsLoggedWithWhatTheStoreChanged() {
    result =
        recorded(
            new GroupWideChange(
                SOURCE,
                ALPHA,
                false,
                Set.of(),
                false,
                false,
                GroupRowChanges.NONE.withCreated(),
                false),
            new GroupWideChange(
                SOURCE,
                BRAVO,
                true,
                Set.of(),
                false,
                false,
                GroupRowChanges.NONE.withDeleted(),
                false),
            new GroupWideChange(
                SOURCE,
                UNHELD,
                false,
                Set.of(),
                false,
                false,
                GroupRowChanges.NONE.withRenamed(),
                false));
    var appender = attachAppender();
    try {
      recorder.recordBatch(
          List.of(
              new ObjectGroupHostRecord(SOURCE, ALPHA, ObjectGroupHostRecord.Kind.REACTIVATED)));

      assertThat(appender.list)
          .filteredOn(event -> event.getLevel() == Level.INFO)
          .extracting(ILoggingEvent::getFormattedMessage)
          .containsExactly(
              "Object Group " + ALPHA + " of source " + SOURCE + ": created",
              "Object Group " + BRAVO + " of source " + SOURCE + ": deleted; ended its memberships",
              "Object Group " + UNHELD + " of source " + SOURCE + ": renamed");
    } finally {
      detachAppender(appender);
    }
  }

  /**
   * The store counted the source's revision; the announcement waits for the caller to commit the
   * batch, so recording publishes nothing.
   */
  @Test
  void recordingABatchReturnsEachChangedSourcesAnnouncementWithoutPublishingIt() {
    result =
        new RecordedSteps(
            List.of(
                new RecordedStep(
                    List.of(),
                    List.of(new MembershipChange(SOURCE, ALPHA, OBJECT_ID, true)),
                    List.of())),
            List.of(HELD_ALPHA),
            List.of(),
            Map.of(SOURCE, 4L));

    var announcements =
        recorder.recordBatch(List.of(reported(GroupChange.join(OBJECT_ID, ALPHA)))).announcements();

    assertThat(announcements)
        .containsExactly(
            new ObjectGroupAnnouncement(
                SOURCE, 4, List.of(new ObjectGroupOperation.Joined(OBJECT_ID, ALPHA))));
    verifyNoInteractions(publisher);
  }

  /**
   * A membership of a group the host does not hold takes a revision, which is announced with
   * nothing for a browser to apply, so the source's announced revisions follow each other.
   */
  @Test
  void aChangeNoBrowserSeesIsAnnouncedWithoutOperations() {
    result =
        new RecordedSteps(
            List.of(
                new RecordedStep(
                    List.of(),
                    List.of(new MembershipChange(SOURCE, UNHELD, OBJECT_ID, true)),
                    List.of())),
            List.of(),
            List.of(),
            Map.of(SOURCE, 2L));

    var announcements =
        recorder
            .recordBatch(List.of(reported(GroupChange.join(OBJECT_ID, UNHELD))))
            .announcements();

    assertThat(announcements).containsExactly(new ObjectGroupAnnouncement(SOURCE, 2, List.of()));
  }

  /** A batch applied again changes no row: the store counts no revision, and nothing goes out. */
  @Test
  void aBatchThatChangedNothingHasNothingToAnnounce() {
    assertThat(
            recorder
                .recordBatch(List.of(reported(GroupChange.join(OBJECT_ID, ALPHA))))
                .announcements())
        .isEmpty();
  }

  /**
   * The memberships member lists ended of the objects they left out, asking to hide those orphaned,
   * come back with the announcements, for the batch to take those objects off the map once it
   * committed.
   */
  @Test
  void recordingABatchReturnsWhatItsHidingMemberListsLeftOut() {
    var leftOut = new MembershipChange(SOURCE, ALPHA, OBJECT_ID, false);
    result =
        new RecordedSteps(
            List.of(new RecordedStep(List.of(), List.of(leftOut), List.of(leftOut))),
            List.of(HELD_ALPHA),
            List.of(),
            Map.of(SOURCE, 4L));

    var recorded =
        recorder.recordBatch(
            List.of(reported(GroupChange.members(ALPHA, Set.of(), GroupChange.Orphans.HIDE))));

    assertThat(recorded.leftOutToHide()).containsExactly(leftOut);
  }

  @Test
  void eachAnnouncementIsPublishedInTurn() {
    var first = new ObjectGroupAnnouncement(SOURCE, 1, List.of());
    var second = new ObjectGroupAnnouncement(OTHER_SOURCE, 3, List.of());

    recorder.announce(List.of(first, second));

    var order = inOrder(publisher);
    order.verify(publisher).publish(first);
    order.verify(publisher).publish(second);
  }

  /** The changes are committed; the browsers that miss the announcement get them on subscribe. */
  @Test
  void anAnnouncementThatFailsToPublishIsLoggedWithoutFailing() {
    doThrow(new IllegalStateException("redis down")).when(publisher).publish(any());
    var appender = attachAppender();
    try {
      assertThatCode(
              () -> recorder.announce(List.of(new ObjectGroupAnnouncement(SOURCE, 1, List.of()))))
          .doesNotThrowAnyException();

      assertThat(appender.list)
          .filteredOn(event -> event.getLevel() == Level.WARN)
          .singleElement()
          .extracting(ILoggingEvent::getFormattedMessage)
          .asString()
          .contains(SOURCE.toString(), "revision 1");
    } finally {
      detachAppender(appender);
    }
  }

  /**
   * A failed publish most likely means Redis is unreachable: the rest of the batch is not tried, so
   * the batch is held for one Redis timeout, not one per changed source.
   */
  @Test
  void aFailedPublishEndsTheBatchsAnnouncingAndLogsHowManyWereNotAnnounced() {
    doThrow(new IllegalStateException("redis down")).when(publisher).publish(any());
    var appender = attachAppender();
    try {
      recorder.announce(
          List.of(
              new ObjectGroupAnnouncement(SOURCE, 1, List.of()),
              new ObjectGroupAnnouncement(OTHER_SOURCE, 3, List.of())));

      verify(publisher, times(1)).publish(any());
      assertThat(appender.list)
          .filteredOn(event -> event.getLevel() == Level.WARN)
          .singleElement()
          .extracting(ILoggingEvent::getFormattedMessage)
          .asString()
          .contains("2 source(s)");
    } finally {
      detachAppender(appender);
    }
  }

  private static RecordedSteps recorded(GroupWideChange... changes) {
    return new RecordedSteps(
        List.of(new RecordedStep(List.of(changes), List.of(), List.of())),
        List.of(),
        List.of(),
        Map.of());
  }

  /** Group Changes the integration reported for the source. */
  private static ReportedGroupChanges reported(GroupChange... changes) {
    return new ReportedGroupChanges(SOURCE, INTEGRATION_ID, List.of(changes));
  }

  private static ListAppender<ILoggingEvent> attachAppender() {
    var appender = new ListAppender<ILoggingEvent>();
    appender.start();
    ((Logger) LoggerFactory.getLogger(GroupChangeRecorder.class)).addAppender(appender);
    return appender;
  }

  private static void detachAppender(ListAppender<ILoggingEvent> appender) {
    ((Logger) LoggerFactory.getLogger(GroupChangeRecorder.class)).detachAppender(appender);
    appender.stop();
  }
}
