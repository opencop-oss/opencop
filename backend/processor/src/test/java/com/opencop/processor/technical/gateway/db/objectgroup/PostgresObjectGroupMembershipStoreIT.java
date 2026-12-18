// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.gateway.db.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.component.database.AbstractDatabaseIT;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.processor.business.model.objectgroup.GroupMembers;
import com.opencop.processor.business.model.objectgroup.GroupRowChanges;
import com.opencop.processor.business.model.objectgroup.GroupWideChange;
import com.opencop.processor.business.model.objectgroup.HeldObjectGroup;
import com.opencop.processor.business.model.objectgroup.MembershipChange;
import com.opencop.processor.business.model.objectgroup.MembershipChanges;
import com.opencop.processor.business.model.objectgroup.RecordedSteps;
import com.opencop.processor.component.support.ProcessorComponentTestDatabaseConfig;
import com.opencop.processor.technical.spring.config.ConnectionWriteGuardConfig;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisReactiveAutoConfiguration;
import org.springframework.boot.data.redis.autoconfigure.DataRedisRepositoriesAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

@SpringBootTest(
    webEnvironment = WebEnvironment.NONE,
    classes = PostgresObjectGroupMembershipStoreIT.TestApplication.class)
class PostgresObjectGroupMembershipStoreIT extends AbstractDatabaseIT {

  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000901");
  private static final UUID OTHER_SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000902");
  private static final String OBJECT_ID = "OBJECT-1";
  private static final String OTHER_OBJECT_ID = "OBJECT-2";
  private static final String ALPHA = "group-alpha";
  private static final String BRAVO = "group-bravo";
  private static final String CHARLIE = "group-charlie";

  @Autowired private PostgresObjectGroupMembershipStore store;
  @Autowired private JdbcTemplate jdbcTemplate;

  @BeforeEach
  void clearMemberships() {
    jdbcTemplate.execute("TRUNCATE TABLE geo.object_group_membership");
    jdbcTemplate.execute("TRUNCATE TABLE geo.object_group_observation");
    jdbcTemplate.execute("TRUNCATE TABLE geo.object_group");
  }

  @Test
  void recordsJoinsAndLeavesOfSeveralSourcesTogether() {
    recordSteps(
        memberships(
            Map.of(
                SOURCE,
                List.of(GroupChange.join(OBJECT_ID, ALPHA), GroupChange.join(OBJECT_ID, BRAVO)),
                OTHER_SOURCE,
                List.of(GroupChange.join(OTHER_OBJECT_ID, ALPHA)))));

    recordSteps(memberships(Map.of(SOURCE, List.of(GroupChange.leave(OBJECT_ID, ALPHA)))));

    assertThat(groupsByObject(SOURCE)).isEqualTo(Map.of(OBJECT_ID, Set.of(BRAVO)));
    assertThat(groupsByObject(OTHER_SOURCE)).isEqualTo(Map.of(OTHER_OBJECT_ID, Set.of(ALPHA)));
  }

  @Test
  void recordingTheSameChangesAgainIsHarmless() {
    var changes = memberships(Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA))));

    recordSteps(changes);
    recordSteps(changes);
    recordSteps(memberships(Map.of(SOURCE, List.of(GroupChange.leave(OTHER_OBJECT_ID, ALPHA)))));

    assertThat(groupsByObject(SOURCE)).isEqualTo(Map.of(OBJECT_ID, Set.of(ALPHA)));
  }

  /** Memberships may come before their group: nothing checks that the host holds it. */
  @Test
  void aMembershipIsRecordedForAGroupTheHostDoesNotHold() {
    recordSteps(memberships(Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA)))));

    assertThat(groupsByObject(SOURCE)).isEqualTo(Map.of(OBJECT_ID, Set.of(ALPHA)));
  }

  @Test
  void endingAGroupEndsEveryMembershipInItAndNoOther() {
    recordSteps(
        memberships(
            Map.of(
                SOURCE,
                List.of(
                    GroupChange.join(OBJECT_ID, ALPHA),
                    GroupChange.join(OTHER_OBJECT_ID, ALPHA),
                    GroupChange.join(OBJECT_ID, BRAVO)),
                OTHER_SOURCE,
                List.of(GroupChange.join(OBJECT_ID, ALPHA)))));

    recordSteps(ended(retired(ALPHA)));

    assertThat(groupsByObject(SOURCE)).isEqualTo(Map.of(OBJECT_ID, Set.of(BRAVO)));
    assertThat(groupsByObject(OTHER_SOURCE)).isEqualTo(Map.of(OBJECT_ID, Set.of(ALPHA)));
  }

  /** A member list ends only the memberships in its group of the objects it leaves out. */
  @Test
  void endingAGroupToAMemberListKeepsTheListedMembers() {
    recordSteps(
        memberships(
            Map.of(
                SOURCE,
                List.of(
                    GroupChange.join(OBJECT_ID, ALPHA),
                    GroupChange.join(OTHER_OBJECT_ID, ALPHA),
                    GroupChange.join(OTHER_OBJECT_ID, BRAVO)),
                OTHER_SOURCE,
                List.of(GroupChange.join(OTHER_OBJECT_ID, ALPHA)))));

    recordSteps(ended(keeping(ALPHA, OBJECT_ID)));

    assertThat(groupsByObject(SOURCE))
        .isEqualTo(Map.of(OBJECT_ID, Set.of(ALPHA), OTHER_OBJECT_ID, Set.of(BRAVO)));
    assertThat(groupsByObject(OTHER_SOURCE)).isEqualTo(Map.of(OTHER_OBJECT_ID, Set.of(ALPHA)));
  }

  @Test
  void aGroupGoneUpstreamIsRecordedGoneOnlyWhileTheHostHoldsIt() {
    holdGroup(ALPHA);

    recordSteps(ended(retired(ALPHA), retired(BRAVO)));

    assertThat(isGone(ALPHA)).isTrue();
    assertThat(isGone(BRAVO)).isFalse();
  }

  /** A deleted group is kept only as a record, so the host no longer holds it. */
  @Test
  void aGroupTheHostDeletedIsNotRecordedGoneWhenItsRowIsKept() {
    holdDeletedGroup(ALPHA);

    recordSteps(ended(retired(ALPHA)));

    assertThat(isGone(ALPHA)).isFalse();
  }

  /** A deletion arriving after a report of the group gone upstream undoes that report. */
  @Test
  void aGroupTheHostDeletedIsNoLongerRecordedGone() {
    holdGroup(ALPHA);
    recordSteps(ended(retired(ALPHA)));

    recordSteps(ended(deleted(ALPHA)));

    assertThat(isGone(ALPHA)).isFalse();
  }

  /** Groups end before the batch's joins apply, so a join after a deletion stays. */
  @Test
  void aJoinRecordedWithItsGroupsEndingIsKept() {
    recordSteps(memberships(Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA)))));

    recordSteps(
        new MembershipChanges(
            List.of(deleted(ALPHA)),
            Map.of(SOURCE, List.of(GroupChange.join(OTHER_OBJECT_ID, ALPHA)))));

    assertThat(groupsByObject(SOURCE)).isEqualTo(Map.of(OTHER_OBJECT_ID, Set.of(ALPHA)));
  }

  @Test
  void aJoinToAGroupRecordedGoneIsNotRecorded() {
    holdGroup(ALPHA);
    recordSteps(ended(retired(ALPHA)));

    recordSteps(memberships(Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA)))));

    assertThat(groupsByObject(SOURCE)).isEmpty();
  }

  /**
   * A retirement and a later join in one batch record what they would across two: the join is kept
   * only when the group was not recorded gone, which happens only while the host holds it.
   */
  @Test
  void aJoinAfterARetirementInTheSameBatchCountsOnlyForAGroupTheHostDoesNotHold() {
    holdGroup(ALPHA);

    recordSteps(
        new MembershipChanges(
            List.of(retired(ALPHA), retired(BRAVO)),
            Map.of(
                SOURCE,
                List.of(GroupChange.join(OBJECT_ID, ALPHA), GroupChange.join(OBJECT_ID, BRAVO)))));

    assertThat(groupsByObject(SOURCE)).isEqualTo(Map.of(OBJECT_ID, Set.of(BRAVO)));
  }

  @Test
  void repeatingADeletionIsHarmless() {
    holdGroup(ALPHA);
    recordSteps(memberships(Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA)))));
    var deletion = ended(deleted(ALPHA));

    recordSteps(deletion);
    recordSteps(deletion);

    assertThat(groupsByObject(SOURCE)).isEmpty();
    assertThat(isGone(ALPHA)).isFalse();
  }

  @Test
  void aGroupKeepsTheTimeItWasFirstRecordedGone() {
    holdGroup(ALPHA);
    recordSteps(ended(retired(ALPHA)));
    var firstRecorded = goneUpstreamAt(ALPHA);

    recordSteps(ended(retired(ALPHA)));

    assertThat(goneUpstreamAt(ALPHA)).isEqualTo(firstRecorded);
  }

  @Test
  void aReactivatedGroupIsNoLongerRecordedGoneAndIsJoinedAgain() {
    holdGroup(ALPHA);
    recordSteps(ended(retired(ALPHA)));

    recordSteps(
        new MembershipChanges(
            List.of(reactivated(ALPHA)),
            Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA)))));

    assertThat(isGone(ALPHA)).isFalse();
    assertThat(groupsByObject(SOURCE)).isEqualTo(Map.of(OBJECT_ID, Set.of(ALPHA)));
  }

  /** A reactivation leaves the memberships recorded since the group was last ended. */
  @Test
  void aReactivationKeepsTheGroupsMemberships() {
    recordSteps(memberships(Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA)))));

    recordSteps(ended(reactivated(ALPHA)));

    assertThat(groupsByObject(SOURCE)).isEqualTo(Map.of(OBJECT_ID, Set.of(ALPHA)));
  }

  /** A group forgotten and then retired again in one step is gone from the later retirement. */
  @Test
  void aGroupForgottenThenRetiredInOneStepIsRecordedGoneAnew() {
    holdGroup(ALPHA);
    jdbcTemplate.update(
        "INSERT INTO geo.object_group_observation (source, group_key, gone_upstream_at)"
            + " VALUES (?, ?, '2020-01-01T00:00:00Z')",
        SOURCE,
        ALPHA);
    var firstRecorded = goneUpstreamAt(ALPHA);

    recordSteps(ended(new GroupWideChange(SOURCE, ALPHA, true, true, true)));

    assertThat(isGone(ALPHA)).isTrue();
    assertThat(goneUpstreamAt(ALPHA)).isNotEqualTo(firstRecorded);
  }

  /**
   * Steps apply in order: a join in a step before a reactivation is read against the group as it
   * was, recorded gone, and one after it against the group no longer gone.
   */
  @Test
  void aBatchsStepsApplyOneAfterTheOther() {
    holdGroup(ALPHA);
    recordSteps(ended(retired(ALPHA)));

    recordSteps(
        memberships(Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA)))),
        new MembershipChanges(
            List.of(reactivated(ALPHA)),
            Map.of(SOURCE, List.of(GroupChange.join(OTHER_OBJECT_ID, ALPHA)))));

    assertThat(groupsByObject(SOURCE)).isEqualTo(Map.of(OTHER_OBJECT_ID, Set.of(ALPHA)));
  }

  /**
   * The one repeat that records something else: a join before the reactivation of a group recorded
   * gone is dropped the first time, and recorded when the committed steps are repeated, the
   * reactivation having already forgotten the group was gone.
   */
  @Test
  void repeatingAJoinBeforeTheReactivationOfAGroupRecordedGoneRecordsTheJoin() {
    holdGroup(ALPHA);
    recordSteps(ended(retired(ALPHA)));
    var join = memberships(Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA))));
    var reactivation = ended(reactivated(ALPHA));

    recordSteps(join, reactivation);
    assertThat(groupsByObject(SOURCE)).isEmpty();

    recordSteps(join, reactivation);
    assertThat(groupsByObject(SOURCE)).isEqualTo(Map.of(OBJECT_ID, Set.of(ALPHA)));
  }

  /**
   * The steps report what took effect: a group counts as recorded gone only when that record was
   * written, and as forgotten only when one was removed, so a create of a group never recorded gone
   * reports nothing forgotten.
   */
  @Test
  void theStepsReportOnlyTheRecordsOfGroupsGoneThatTheyWroteOrRemoved() {
    holdGroup(ALPHA);

    var retiring = recordSteps(ended(retired(ALPHA), retired(BRAVO)));
    var retiringAgain = recordSteps(ended(retired(ALPHA)));
    var creating = recordSteps(ended(reactivated(ALPHA), reactivated(BRAVO)));

    assertThat(retiring.groupWideChanges())
        .containsExactly(
            new GroupWideChange(SOURCE, ALPHA, false, false, true),
            GroupWideChange.none(SOURCE, BRAVO));
    assertThat(retiringAgain.groupWideChanges())
        .containsExactly(GroupWideChange.none(SOURCE, ALPHA));
    assertThat(creating.groupWideChanges())
        .containsExactly(
            new GroupWideChange(SOURCE, ALPHA, false, true, false),
            new GroupWideChange(SOURCE, BRAVO, false, false, false));
  }

  /**
   * The steps report memberships ended only when they ended some: a member list that keeps every
   * member, as one repeated unchanged does, ends nothing.
   */
  @Test
  void theStepsReportEndingMembershipsOnlyWhenTheyEndedSome() {
    recordSteps(memberships(Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA)))));

    var keepingAll = recordSteps(ended(keeping(ALPHA, OBJECT_ID), retired(BRAVO)));
    var trimming = recordSteps(ended(keeping(ALPHA, OTHER_OBJECT_ID)));

    assertThat(keepingAll.groupWideChanges())
        .containsExactly(GroupWideChange.none(SOURCE, ALPHA), GroupWideChange.none(SOURCE, BRAVO));
    assertThat(trimming.groupWideChanges()).containsExactly(keeping(ALPHA, OTHER_OBJECT_ID));
    assertThat(groupsByObject(SOURCE)).isEmpty();
  }

  /**
   * A member list hiding what it leaves orphaned reports each membership it ended, for the host to
   * take those objects off the map: an empty one, which ends every membership of its group, reports
   * them all, while the step still counts it as one change ending them all. A retirement reports
   * none, and of a group the host never held, only the memberships it ended.
   */
  @Test
  void aMemberListHidingWhatItLeavesOutReportsTheMembershipsItEnded() {
    recordSteps(
        memberships(
            Map.of(
                SOURCE,
                List.of(
                    GroupChange.join(OBJECT_ID, ALPHA),
                    GroupChange.join(OTHER_OBJECT_ID, ALPHA),
                    GroupChange.join(OBJECT_ID, BRAVO),
                    GroupChange.join(OTHER_OBJECT_ID, BRAVO),
                    GroupChange.join(OBJECT_ID, CHARLIE)))));

    var recorded =
        recordSteps(
            ended(
                hidingAllBut(ALPHA, Set.of(OBJECT_ID)),
                hidingAllBut(BRAVO, Set.of()),
                retired(CHARLIE)));

    assertThat(recorded.leftOutToHide())
        .containsExactly(
            new MembershipChange(SOURCE, ALPHA, OTHER_OBJECT_ID, false),
            new MembershipChange(SOURCE, BRAVO, OBJECT_ID, false),
            new MembershipChange(SOURCE, BRAVO, OTHER_OBJECT_ID, false));
    assertThat(recorded.steps().getFirst().memberships())
        .containsExactly(new MembershipChange(SOURCE, ALPHA, OTHER_OBJECT_ID, false));
    assertThat(recorded.groupWideChanges())
        .containsExactly(
            hidingAllBut(ALPHA, Set.of(OBJECT_ID)),
            hidingAllBut(BRAVO, Set.of()),
            new GroupWideChange(SOURCE, CHARLIE, true, false, false));
    assertThat(groupsByObject(SOURCE)).isEqualTo(Map.of(OBJECT_ID, Set.of(ALPHA)));
  }

  /**
   * A member list repeated after it committed, as a retried batch repeats it, finds the memberships
   * it ended gone, and so reports nothing to hide: what it left out stays on the live map if the
   * batch failed before publishing its hides.
   */
  @Test
  void aMemberListRepeatedAfterItCommittedReportsNothingToHide() {
    recordSteps(
        memberships(
            Map.of(
                SOURCE,
                List.of(
                    GroupChange.join(OBJECT_ID, ALPHA),
                    GroupChange.join(OTHER_OBJECT_ID, ALPHA)))));

    var first = recordSteps(ended(hidingAllBut(ALPHA, Set.of(OBJECT_ID))));
    var repeated = recordSteps(ended(hidingAllBut(ALPHA, Set.of(OBJECT_ID))));

    assertThat(first.leftOutToHide())
        .containsExactly(new MembershipChange(SOURCE, ALPHA, OTHER_OBJECT_ID, false));
    assertThat(repeated.leftOutToHide()).isEmpty();
    assertThat(repeated.groupWideChanges()).containsExactly(GroupWideChange.none(SOURCE, ALPHA));
  }

  /** A member list keeping what it leaves out, or hiding it but ending nothing, reports none. */
  @Test
  void aMemberListKeepingWhatItLeavesOutReportsNothingToHide() {
    recordSteps(
        memberships(
            Map.of(
                SOURCE,
                List.of(
                    GroupChange.join(OBJECT_ID, ALPHA),
                    GroupChange.join(OTHER_OBJECT_ID, ALPHA),
                    GroupChange.join(OBJECT_ID, BRAVO)))));

    var keeping =
        recordSteps(
            ended(
                keeping(ALPHA, OBJECT_ID),
                new GroupWideChange(
                    SOURCE, BRAVO, true, Set.of(), false, false, GroupRowChanges.NONE, false)));
    var endingNothing = recordSteps(ended(hidingAllBut(CHARLIE, Set.of(OBJECT_ID))));

    assertThat(keeping.leftOutToHide()).isEmpty();
    assertThat(endingNothing.leftOutToHide()).isEmpty();
    assertThat(endingNothing.groupWideChanges())
        .containsExactly(GroupWideChange.none(SOURCE, CHARLIE));
  }

  /**
   * A group emptied to hide its orphans and deleted by the host in one batch ends its memberships
   * in one step, which still reports each of them, whether another group holds its object or not.
   */
  @Test
  void aGroupEmptiedToHideItsOrphansThenDeletedInOneStepReportsTheMembershipsItEnded() {
    holdGroup(ALPHA);
    recordSteps(
        memberships(
            Map.of(
                SOURCE,
                List.of(
                    GroupChange.join(OBJECT_ID, ALPHA),
                    GroupChange.join(OTHER_OBJECT_ID, ALPHA),
                    GroupChange.join(OBJECT_ID, BRAVO)))));

    var recorded = recordSteps(ended(emptiedToHideThenDeleted(ALPHA)));

    assertThat(recorded.leftOutToHide())
        .containsExactlyInAnyOrder(
            new MembershipChange(SOURCE, ALPHA, OBJECT_ID, false),
            new MembershipChange(SOURCE, ALPHA, OTHER_OBJECT_ID, false));
    assertThat(groupsByObject(SOURCE)).isEqualTo(Map.of(OBJECT_ID, Set.of(BRAVO)));
  }

  /**
   * A group's retirement already ended its memberships, so emptying it to hide its orphans and then
   * deleting it ends none, and reports nothing to hide: its former members stay on the map.
   */
  @Test
  void aRetiredGroupEmptiedToHideItsOrphansThenDeletedReportsNothingToHide() {
    holdGroup(ALPHA);
    recordSteps(memberships(Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA)))));
    recordSteps(ended(retired(ALPHA)));

    var recorded = recordSteps(ended(emptiedToHideThenDeleted(ALPHA)));

    assertThat(recorded.leftOutToHide()).isEmpty();
    assertThat(groupsByObject(SOURCE)).isEmpty();
  }

  /** A deletion that ends a group's memberships and forgets it was gone reports both. */
  @Test
  void aStepReportsEndingEveryMembershipAndForgettingTheGroupTogether() {
    recordSteps(memberships(Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA)))));
    recordGone(ALPHA);

    var deleting = recordSteps(ended(deleted(ALPHA)));

    assertThat(deleting.groupWideChanges()).containsExactly(deleted(ALPHA));
    assertThat(groupsByObject(SOURCE)).isEmpty();
  }

  /**
   * The host creating or deleting a group changes what browsers hold though no row of the
   * processor's changed, so it counts a revision. A group the host created comes back with the
   * Memberships recorded under its key once the steps applied.
   */
  @Test
  void aGroupTheHostCreatedCountsARevisionAndComesBackWithItsMemberships() {
    recordSteps(
        memberships(
            Map.of(
                SOURCE,
                List.of(
                    GroupChange.join(OTHER_OBJECT_ID, ALPHA),
                    GroupChange.join(OBJECT_ID, ALPHA)))));
    holdGroup(ALPHA);
    var created =
        new GroupWideChange(
            SOURCE, ALPHA, false, Set.of(), true, false, GroupRowChanges.NONE.withCreated(), false);

    var creating = recordSteps(ended(created));

    assertThat(creating.groupWideChanges())
        .containsExactly(
            new GroupWideChange(
                SOURCE,
                ALPHA,
                false,
                Set.of(),
                false,
                false,
                GroupRowChanges.NONE.withCreated(),
                false));
    assertThat(creating.createdGroupMembers())
        .containsExactly(new GroupMembers(SOURCE, ALPHA, List.of(OBJECT_ID, OTHER_OBJECT_ID)));
    assertThat(creating.heldGroups()).singleElement().extracting("key").isEqualTo(ALPHA);
    assertThat(creating.revisions()).containsOnlyKeys(SOURCE);
  }

  /**
   * A rename changes no row of the processor's but what browsers hold of the group, so it counts a
   * revision. The group comes back as it stands, still recorded gone here.
   */
  @Test
  void aGroupTheHostRenamedCountsARevisionAndComesBackAsItStands() {
    holdGroup(ALPHA);
    recordGone(ALPHA);
    var renamed =
        new GroupWideChange(
            SOURCE,
            ALPHA,
            false,
            Set.of(),
            false,
            false,
            GroupRowChanges.NONE.withRenamed(),
            false);

    var renaming = recordSteps(ended(renamed));

    assertThat(renaming.groupWideChanges()).containsExactly(renamed);
    assertThat(renaming.heldGroups())
        .singleElement()
        .extracting(HeldObjectGroup::state)
        .isEqualTo(ObjectGroupState.RETIRED);
    assertThat(renaming.revisions()).containsOnlyKeys(SOURCE);
  }

  /** A create that found its group already there, and not recorded gone, changes nothing. */
  @Test
  void aRepeatedCreateCountsNoRevision() {
    holdGroup(ALPHA);

    var repeating = recordSteps(ended(reactivated(ALPHA)));

    assertThat(repeating.revisions()).isEmpty();
    assertThat(repeating.createdGroupMembers()).isEmpty();
  }

  /** A join before a reactivation of a group not recorded gone counts, as in separate batches. */
  @Test
  void aJoinInAStepBeforeAReactivationOfAGroupNotRecordedGoneCounts() {
    recordSteps(
        memberships(Map.of(SOURCE, List.of(GroupChange.join(OBJECT_ID, ALPHA)))),
        ended(reactivated(ALPHA)));

    assertThat(groupsByObject(SOURCE)).isEqualTo(Map.of(OBJECT_ID, Set.of(ALPHA)));
  }

  private void holdGroup(String groupKey) {
    jdbcTemplate.update(
        "INSERT INTO geo.object_group (source, group_key, name, locked)"
            + " VALUES (?, ?, 'Held', true)",
        SOURCE,
        groupKey);
  }

  private void holdDeletedGroup(String groupKey) {
    jdbcTemplate.update(
        "INSERT INTO geo.object_group (source, group_key, name, locked, deleted_at)"
            + " VALUES (?, ?, 'Deleted', true, now())",
        SOURCE,
        groupKey);
  }

  /** A Group Observation recorded before the steps, as the processor writes one. */
  private void recordGone(String groupKey) {
    jdbcTemplate.update(
        "INSERT INTO geo.object_group_observation (source, group_key, gone_upstream_at)"
            + " VALUES (?, ?, now())",
        SOURCE,
        groupKey);
  }

  private boolean isGone(String groupKey) {
    return jdbcTemplate.queryForObject(
            "SELECT count(*) FROM geo.object_group_observation WHERE source = ? AND group_key = ?",
            Integer.class,
            SOURCE,
            groupKey)
        == 1;
  }

  private Object goneUpstreamAt(String groupKey) {
    return jdbcTemplate.queryForObject(
        "SELECT gone_upstream_at FROM geo.object_group_observation"
            + " WHERE source = ? AND group_key = ?",
        Object.class,
        SOURCE,
        groupKey);
  }

  private Map<String, Set<String>> groupsByObject(UUID source) {
    var groups = new LinkedHashMap<String, Set<String>>();
    jdbcTemplate.query(
        "SELECT object_id, group_key FROM geo.object_group_membership WHERE source = ?",
        row -> {
          groups
              .computeIfAbsent(row.getString("object_id"), _ -> new LinkedHashSet<>())
              .add(row.getString("group_key"));
        },
        source);
    return groups;
  }

  private static MembershipChanges memberships(Map<UUID, List<GroupChange>> changes) {
    return new MembershipChanges(List.of(), changes);
  }

  private static MembershipChanges ended(GroupWideChange... groupWideChanges) {
    return new MembershipChanges(List.of(groupWideChanges), Map.of());
  }

  /** Records the steps as asked, whatever the store found of their sources. */
  private RecordedSteps recordSteps(MembershipChanges... steps) {
    var sources = new LinkedHashSet<UUID>();
    for (var step : steps) {
      step.groupWideChanges().forEach(change -> sources.add(change.source()));
      sources.addAll(step.memberships().keySet());
    }
    return store.recordSteps(sources, _ -> List.of(steps));
  }

  private static GroupWideChange keeping(String groupKey, String objectId) {
    return new GroupWideChange(
        SOURCE, groupKey, true, Set.of(objectId), false, false, GroupRowChanges.NONE, false);
  }

  /** A member list keeping these objects and hiding those it leaves orphaned. */
  private static GroupWideChange hidingAllBut(String groupKey, Set<String> kept) {
    return new GroupWideChange(
        SOURCE, groupKey, true, kept, false, false, GroupRowChanges.NONE, true);
  }

  private static GroupWideChange retired(String groupKey) {
    return new GroupWideChange(SOURCE, groupKey, true, false, true);
  }

  private static GroupWideChange deleted(String groupKey) {
    return new GroupWideChange(SOURCE, groupKey, true, true, false);
  }

  /**
   * An empty member list hiding what it leaves orphaned and the host's deletion of its group, as
   * one batch makes them one step.
   */
  private static GroupWideChange emptiedToHideThenDeleted(String groupKey) {
    return new GroupWideChange(
        SOURCE,
        groupKey,
        true,
        Set.of(),
        true,
        false,
        new GroupRowChanges(false, true, false),
        true);
  }

  private static GroupWideChange reactivated(String groupKey) {
    return new GroupWideChange(SOURCE, groupKey, false, true, false);
  }

  @SpringBootConfiguration
  @EnableAutoConfiguration(
      exclude = {
        DataRedisAutoConfiguration.class,
        DataRedisReactiveAutoConfiguration.class,
        DataRedisRepositoriesAutoConfiguration.class
      })
  @Import({
    PostgresObjectGroupMembershipStore.class,
    ConnectionWriteGuardConfig.class,
    ProcessorComponentTestDatabaseConfig.class
  })
  static class TestApplication {}
}
