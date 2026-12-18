// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.livemap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.sdk.model.provenance.FeatureProvenance;
import com.opencop.core.sdk.model.provenance.FeatureProvenance.FeatureSourceKind;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange.Orphans;
import com.opencop.processor.business.model.livemap.HideRequest;
import com.opencop.processor.business.model.objectgroup.MembershipChange;
import com.opencop.processor.business.usecase.livemap.MemberListEndings.ListedAt;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

class MemberListEndingsTest {

  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000b01");
  private static final UUID OTHER_SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000b02");
  private static final String ALPHA = "group-alpha";
  private static final String BRAVO = "group-bravo";
  private static final String KEPT = "object-kept";
  private static final String DROPPED = "object-dropped";
  private static final String HELD = "object-held";
  private static final Instant NOW = Instant.parse("2026-12-03T10:00:00Z");
  private static final ListedAt FIRST = at(1);
  private static final ListedAt SECOND = at(2);
  private static final ListedAt THIRD = at(3);

  private final MemberListEndings endings = new MemberListEndings();
  private final Logger logger = (Logger) LoggerFactory.getLogger(MemberListEndings.class);
  private final ListAppender<ILoggingEvent> logs = new ListAppender<>();

  @BeforeEach
  void captureLogs() {
    logs.start();
    logger.addAppender(logs);
  }

  @AfterEach
  void releaseLogs() {
    logger.detachAppender(logs);
  }

  /**
   * A hiding list that drops what an earlier list of the batch kept asks it where it stands, not
   * where the group's first list stands: an object the batch maps between them goes.
   */
  @Test
  void aHidingListAsksWhatItDropsOfAnEarlierListWhereItStands() {
    assertThat(reported(FIRST, hiding(ALPHA, KEPT, DROPPED))).isEmpty();

    assertThat(reported(SECOND, hiding(ALPHA, KEPT))).contains(request(SECOND, DROPPED));
  }

  /** A hiding list asks the objects the batch joined to its group and it leaves out. */
  @Test
  void aHidingListAsksWhatTheBatchJoinedAndItLeavesOut() {
    reported(FIRST, GroupChange.join(DROPPED, ALPHA), GroupChange.join(KEPT, ALPHA));

    assertThat(reported(SECOND, hiding(ALPHA, KEPT))).contains(request(SECOND, DROPPED));
  }

  /** A join and a hiding list dropping it in the same record ask it where that record stands. */
  @Test
  void aJoinDroppedByAHidingListOfItsRecordIsAsked() {
    assertThat(reported(FIRST, GroupChange.join(DROPPED, ALPHA), hiding(ALPHA)))
        .contains(request(FIRST, DROPPED));
  }

  /** A list keeping its orphans asks nothing, whatever list came before it. */
  @Test
  void aKeepingListAsksNothing() {
    reported(FIRST, hiding(ALPHA, KEPT, DROPPED));

    assertThat(reported(SECOND, keeping(ALPHA, KEPT))).isEmpty();
  }

  /**
   * A hiding list after one keeping its orphans asks what it drops of the members the keeping list
   * gave the group.
   */
  @Test
  void aHidingListAfterAKeepingOneAsksWhatItDrops() {
    reported(FIRST, keeping(ALPHA, KEPT, DROPPED));

    assertThat(reported(SECOND, hiding(ALPHA, KEPT))).contains(request(SECOND, DROPPED));
  }

  /** An object a leave or a retirement already took out of the group is not the list's to end. */
  @Test
  void aHidingListAsksNothingALeaveOrARetirementEndedBeforeIt() {
    reported(FIRST, hiding(ALPHA, KEPT, DROPPED), GroupChange.join(DROPPED, BRAVO));
    reported(SECOND, GroupChange.leave(DROPPED, ALPHA), GroupChange.retire(BRAVO));

    assertThat(reported(THIRD, hiding(ALPHA, KEPT), hiding(BRAVO))).isEmpty();
  }

  /** What one record's hiding lists end in several groups is one request where it stands. */
  @Test
  void aRecordsHidingListsAskTogether() {
    reported(FIRST, GroupChange.join(KEPT, ALPHA), GroupChange.join(DROPPED, BRAVO));

    assertThat(reported(SECOND, hiding(ALPHA), hiding(BRAVO)))
        .contains(request(SECOND, KEPT, DROPPED));
  }

  /** A source's groups are its own: another source's list of the same key ends none of them. */
  @Test
  void anotherSourcesListEndsNothingOfTheSource() {
    reported(FIRST, GroupChange.join(DROPPED, ALPHA));

    assertThat(endings.reported(OTHER_SOURCE, List.of(hiding(ALPHA)), SECOND)).isEmpty();
    assertThat(reported(THIRD, hiding(ALPHA))).contains(request(THIRD, DROPPED));
  }

  /**
   * Of what recording reported, an object the batch never named in its group is asked where the
   * group's first list stands, which alone can have ended it; one it named is left to {@link
   * MemberListEndings#reported}, as here one the first list kept and a retirement then ended.
   */
  @Test
  void whatRecordingEndedOfObjectsNeverNamedIsAskedWhereTheFirstListStands() {
    reported(FIRST, hiding(ALPHA, KEPT));
    reported(SECOND, GroupChange.retire(ALPHA));

    assertThat(endings.endedByFirstLists(List.of(ended(ALPHA, KEPT), ended(ALPHA, HELD))))
        .containsExactly(request(FIRST, HELD));
  }

  /**
   * What recording reports for a group whose first list keeps its orphans, or that no list of the
   * batch named, is not asked: no hiding list can have ended it.
   */
  @Test
  void whatRecordingEndedIsNotAskedWithoutAHidingFirstList() {
    reported(FIRST, keeping(ALPHA, KEPT));
    reported(SECOND, hiding(ALPHA, KEPT));

    assertThat(endings.endedByFirstLists(List.of(ended(ALPHA, HELD), ended(BRAVO, HELD))))
        .isEmpty();
    assertThat(logs.list)
        .extracting(ILoggingEvent::getLevel, ILoggingEvent::getFormattedMessage)
        .containsExactly(
            tuple(
                Level.WARN,
                "No first member list of the batch asked to hide the 1 objects group "
                    + ALPHA
                    + " of source "
                    + SOURCE
                    + " ended; not hidden"),
            tuple(
                Level.WARN,
                "No first member list of the batch asked to hide the 1 objects group "
                    + BRAVO
                    + " of source "
                    + SOURCE
                    + " ended; not hidden"));
  }

  private Optional<HideRequest> reported(ListedAt at, GroupChange... changes) {
    return endings.reported(SOURCE, List.of(changes), at);
  }

  private static GroupChange hiding(String groupKey, String... members) {
    return GroupChange.members(groupKey, Set.of(members), Orphans.HIDE);
  }

  private static GroupChange keeping(String groupKey, String... members) {
    return GroupChange.members(groupKey, Set.of(members), Orphans.KEEP);
  }

  private static MembershipChange ended(String groupKey, String objectId) {
    return new MembershipChange(SOURCE, groupKey, objectId, false);
  }

  private static HideRequest request(ListedAt at, String... objectIds) {
    return new HideRequest(SOURCE, Set.of(objectIds), at.provenance(), at.sequence());
  }

  private static ListedAt at(int sequence) {
    return new ListedAt(
        new FeatureProvenance(
            FeatureSourceKind.DATA_SOURCE,
            null,
            null,
            "ingress-" + sequence,
            "ingress-" + sequence,
            NOW,
            NOW),
        sequence);
  }
}
