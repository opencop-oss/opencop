// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.component.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.component.database.AbstractDatabaseIT;
import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupOperation;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
import com.opencop.processor.business.model.objectgroup.ObjectGroupHostRecord;
import com.opencop.processor.business.model.objectgroup.ObjectGroupMessage;
import com.opencop.processor.business.model.objectgroup.ReportedGroupChanges;
import com.opencop.processor.business.usecase.objectgroup.GroupChangeRecorder;
import com.opencop.processor.component.support.ProcessorComponentTestDatabaseConfig;
import com.opencop.processor.technical.gateway.db.objectgroup.PostgresObjectGroupMembershipStore;
import com.opencop.processor.technical.spring.config.ConnectionWriteGuardConfig;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.LongStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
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

/**
 * Records streams of Group Changes and the host's group records through the recorder over the real
 * membership store. A stream must leave the same rows whether it comes as one batch or one message
 * per batch, since the recorder nets a batch into steps the store then applies, and the two halves
 * only keep that promise together.
 */
@SpringBootTest(
    webEnvironment = WebEnvironment.NONE,
    classes = GroupChangeRecordingIT.TestApplication.class)
class GroupChangeRecordingIT extends AbstractDatabaseIT {

  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000911");
  private static final String OBJECT_ID = "OBJECT-1";
  private static final String OTHER_OBJECT_ID = "OBJECT-2";
  private static final String EARLIER_MEMBER = "OBJECT-0";
  private static final String ALPHA = "group-alpha";
  private static final String UNHELD = "unheld";
  private static final String HELD_NAME = "Held";
  private static final String BRAVO = "group-bravo";

  // The random streams the replay property is checked on: a fixed seed, so a failure repeats.
  private static final long STREAM_SEED = 20_261_103L;
  private static final int STREAM_COUNT = 150;
  private static final int STREAM_LENGTH = 12;
  private static final List<String> STREAM_KEYS = List.of(ALPHA, BRAVO);
  private static final List<String> STREAM_OBJECTS =
      List.of(OBJECT_ID, OTHER_OBJECT_ID, EARLIER_MEMBER);
  // Joins, leaves, retirements, member lists, and the host's creates, renames and deletes.
  private static final int STREAM_MESSAGE_KINDS = 7;
  // What each of the host's renames adds to the group's name, so every rename gives a new one.
  private static final String RENAME_SUFFIX = "+";
  // One message in this many starts a new batch.
  private static final int BATCH_BREAK_ODDS = 3;
  // One of the host's commits in this many fails after its record was sent.
  private static final int FAILED_COMMIT_ODDS = 4;
  // How many batches the host's commits may run ahead of the batch being recorded.
  private static final int HOST_LEAD_LIMIT = 1;
  // Where a browser joins each stream, and which batches are recorded again, as a retried poll
  // records them: drawn apart from the streams, so the streams stay those of the seed above.
  private static final long JOIN_SEED = 20_261_104L;
  // One batch in this many is recorded a second time.
  private static final int RETRY_ODDS = 4;
  private static final String HOLD_GROUP_SQL =
      "INSERT INTO geo.object_group (source, group_key, name, locked) VALUES (?, ?, ?, true)";
  // Picks the group the host holds under a key, beside those it deleted.
  private static final String LIVE_GROUP_OF_KEY =
      " WHERE source = ? AND group_key = ? AND deleted_at IS NULL";
  private static final String GROUP_KEY_COLUMN = "group_key";
  private static final String OBJECT_ID_COLUMN = "object_id";
  private static final UUID MAPPER_ID = UUID.fromString("00000000-0000-4000-8000-000000000919");
  private static final UUID INTEGRATION_ID =
      NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId();
  private static final UUID OTHER_INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-000000000920");

  @Autowired private PostgresObjectGroupMembershipStore store;
  @Autowired private JdbcTemplate jdbcTemplate;

  private final List<ObjectGroupAnnouncement> announced = new ArrayList<>();
  private GroupChangeRecorder recorder;

  @BeforeEach
  void setUp() {
    recorder = new GroupChangeRecorder(store, announced::add);
    seedSource();
  }

  /**
   * A stream of one source's messages for one group, the state of that group before it, and the
   * rows it leaves when its messages apply one at a time.
   *
   * @param held whether the host holds the group
   * @param goneBefore whether the group is recorded gone upstream before the stream
   * @param repeatable whether recording its one batch twice leaves the same rows, which holds for
   *     every stream but a join before the reactivation of a group recorded gone
   */
  private record StreamCase(
      String name,
      boolean held,
      boolean goneBefore,
      boolean repeatable,
      List<ObjectGroupMessage> messages,
      Rows expected) {

    @Override
    public String toString() {
      return name;
    }
  }

  /** The memberships of the source, by object, and whether the group is recorded gone. */
  private record Rows(Map<String, Set<String>> members, boolean gone) {}

  static List<StreamCase> streams() {
    return List.of(
        new StreamCase(
            "join, retire, join of a group the host holds",
            true,
            false,
            true,
            List.of(join(OBJECT_ID), retire(), join(OBJECT_ID)),
            new Rows(Map.of(), true)),
        new StreamCase(
            "join, retire, join of a group the host does not hold",
            false,
            false,
            true,
            List.of(join(OBJECT_ID), retire(), join(OBJECT_ID)),
            new Rows(Map.of(OBJECT_ID, Set.of(ALPHA)), false)),
        new StreamCase(
            "delete, join",
            false,
            true,
            true,
            List.of(deleted(), join(OBJECT_ID)),
            new Rows(Map.of(OBJECT_ID, Set.of(ALPHA)), false)),
        new StreamCase(
            "retire, reactivate, join",
            true,
            false,
            true,
            List.of(retire(), reactivated(), join(OBJECT_ID)),
            new Rows(Map.of(OBJECT_ID, Set.of(ALPHA)), false)),
        new StreamCase(
            "join while gone, reactivate, join",
            true,
            true,
            false,
            List.of(join(OBJECT_ID), reactivated(), join(OTHER_OBJECT_ID)),
            new Rows(Map.of(OTHER_OBJECT_ID, Set.of(ALPHA)), false)),
        new StreamCase(
            "join, member list, join",
            true,
            false,
            true,
            List.of(join(OBJECT_ID), members(OTHER_OBJECT_ID), join(OBJECT_ID)),
            new Rows(Map.of(OBJECT_ID, Set.of(ALPHA), OTHER_OBJECT_ID, Set.of(ALPHA)), false)),
        new StreamCase(
            "join, retire, member list of a group the host holds",
            true,
            false,
            true,
            List.of(join(OBJECT_ID), retire(), members(OBJECT_ID)),
            new Rows(Map.of(), true)),
        new StreamCase(
            "member list while gone, reactivate, member list",
            true,
            true,
            true,
            List.of(members(OBJECT_ID), reactivated(), members(OTHER_OBJECT_ID)),
            new Rows(Map.of(OTHER_OBJECT_ID, Set.of(ALPHA)), false)));
  }

  static List<StreamCase> repeatableStreams() {
    return streams().stream().filter(StreamCase::repeatable).toList();
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("streams")
  void aStreamLeavesTheSameRowsAsOneBatchOrOneMessagePerBatch(StreamCase stream) {
    given(stream);
    recordBatch(stream.messages());
    var asOneBatch = rows();

    given(stream);
    stream.messages().forEach(message -> recordBatch(List.of(message)));
    var oneMessagePerBatch = rows();

    assertThat(asOneBatch).isEqualTo(stream.expected());
    assertThat(oneMessagePerBatch).isEqualTo(stream.expected());
  }

  /**
   * A retried batch records its committed steps again. The one stream that differs, a join before
   * the reactivation of a group recorded gone, is an accepted case the store's own test pins.
   */
  @ParameterizedTest(name = "{0}")
  @MethodSource("repeatableStreams")
  void aBatchRecordedTwiceLeavesTheSameRows(StreamCase stream) {
    given(stream);

    recordBatch(stream.messages());
    recordBatch(stream.messages());

    assertThat(rows()).isEqualTo(stream.expected());
  }

  /**
   * Reports still in flight from an integration the source has left, its connection having moved
   * since, which ended its memberships: only Core's records of its groups apply.
   */
  @Test
  void aStreamFromAnIntegrationTheSourceLeftRecordsOnlyCoresRecords() {
    given(new StreamCase("moved", true, true, true, List.of(), new Rows(Map.of(), true)));

    recordBatch(List.of(joinReportedBy(OTHER_INTEGRATION_ID, OBJECT_ID), deleted()));

    assertThat(rows()).isEqualTo(new Rows(Map.of(), false));
  }

  /**
   * Within a batch, a join its group's retirement follows is dropped, and a retirement a
   * reactivation follows is undone: what is announced is what took effect. Batch by batch, each
   * message is a revision of its own.
   */
  @Test
  void aJoinRetireReactivateJoinStreamAnnouncesWhatTookEffectInOrder() {
    var stream = List.of(join(OBJECT_ID), retire(), reactivated(), join(OTHER_OBJECT_ID));

    givenHeldWithEarlierMember();
    recordBatch(stream);
    var asOneBatch = List.copyOf(announced);

    givenHeldWithEarlierMember();
    stream.forEach(message -> recordBatch(List.of(message)));

    assertThat(asOneBatch)
        .containsExactly(
            announcement(
                1,
                new ObjectGroupOperation.Emptied(ALPHA),
                new ObjectGroupOperation.Joined(OTHER_OBJECT_ID, ALPHA)));
    assertThat(announced)
        .containsExactly(
            announcement(1, new ObjectGroupOperation.Joined(OBJECT_ID, ALPHA)),
            announcement(
                2,
                new ObjectGroupOperation.Emptied(ALPHA),
                new ObjectGroupOperation.Group(alpha(ObjectGroupState.RETIRED))),
            announcement(3, new ObjectGroupOperation.Group(alpha(ObjectGroupState.ACTIVE))),
            announcement(4, new ObjectGroupOperation.Joined(OTHER_OBJECT_ID, ALPHA)));
  }

  /** A reactivation after a join starts a new step: one announcement keeps both steps' order. */
  @Test
  void aBatchOfSeveralStepsIsAnnouncedOnceInTheirOrder() {
    givenHeldWithEarlierMember();

    recordBatch(List.of(retire(), join(OBJECT_ID), reactivated(), join(OTHER_OBJECT_ID)));

    assertThat(announced)
        .containsExactly(
            announcement(
                1,
                new ObjectGroupOperation.Emptied(ALPHA),
                new ObjectGroupOperation.Group(alpha(ObjectGroupState.RETIRED)),
                new ObjectGroupOperation.Group(alpha(ObjectGroupState.ACTIVE)),
                new ObjectGroupOperation.Joined(OTHER_OBJECT_ID, ALPHA)));
    assertThat(rows().members()).containsOnlyKeys(OTHER_OBJECT_ID);
  }

  /** A member list ends only the memberships of the objects it leaves out, one by one. */
  @Test
  void aMemberListAnnouncesTheLeavesAndJoinsItCaused() {
    givenHeldWithEarlierMember();

    recordBatch(List.of(members(OBJECT_ID)));
    recordBatch(
        List.of(
            new ReportedGroupChanges(
                SOURCE, INTEGRATION_ID, List.of(GroupChange.leave(OBJECT_ID, ALPHA)))));

    assertThat(announced)
        .containsExactly(
            announcement(
                1,
                new ObjectGroupOperation.Left(EARLIER_MEMBER, ALPHA),
                new ObjectGroupOperation.Joined(OBJECT_ID, ALPHA)),
            announcement(2, new ObjectGroupOperation.Left(OBJECT_ID, ALPHA)));
  }

  @Test
  void aRepeatedBatchAnnouncesNothingAndKeepsTheRevision() {
    givenHeldWithEarlierMember();

    recordBatch(List.of(join(OBJECT_ID)));
    recordBatch(List.of(join(OBJECT_ID)));

    assertThat(announced)
        .containsExactly(announcement(1, new ObjectGroupOperation.Joined(OBJECT_ID, ALPHA)));
    assertThat(revision()).isOne();
  }

  /**
   * Joins and leaves applied again change no row, so a retried batch of them is silent. A batch
   * that ends a group's memberships and then joins it again is not: applying it again ends and
   * joins them again, and says so, leaving the same memberships.
   */
  @Test
  void aRetriedBatchOfJoinsAndLeavesAnnouncesNothing() {
    givenHeldWithEarlierMember();
    var batch =
        List.of(
            join(OBJECT_ID),
            join(OTHER_OBJECT_ID),
            new ReportedGroupChanges(
                SOURCE, INTEGRATION_ID, List.of(GroupChange.leave(EARLIER_MEMBER, ALPHA))));

    recordBatch(batch);
    recordBatch(batch);

    assertThat(announced).hasSize(1);
    assertThat(revision()).isOne();
  }

  /**
   * A membership of a key the host does not hold waits for its group unseen. It is a committed
   * change, so it takes a revision, announced with nothing for a browser to apply.
   */
  @Test
  void aJoinToAKeyTheHostDoesNotHoldTakesARevisionAnnouncedWithoutOperations() {
    givenHeldWithEarlierMember();

    recordBatch(
        List.of(
            new ReportedGroupChanges(
                SOURCE, INTEGRATION_ID, List.of(GroupChange.join(OBJECT_ID, UNHELD)))));

    assertThat(rows().members()).containsEntry(OBJECT_ID, Set.of(UNHELD));
    assertThat(announced).containsExactly(announcement(1));
    assertThat(revision()).isOne();
  }

  @Test
  void aJoinToAGroupRecordedGoneIsNeitherRecordedNorAnnounced() {
    given(new StreamCase("gone", true, true, true, List.of(), new Rows(Map.of(), true)));

    recordBatch(List.of(join(OBJECT_ID)));

    assertThat(rows().members()).isEmpty();
    assertThat(announced).isEmpty();
  }

  /**
   * A rename whose commit failed leaves the group as it was. It is told as it stands, which changes
   * nothing a browser holds.
   */
  @Test
  void aRenameWhoseCommitFailedAnnouncesTheGroupAsItStands() {
    givenHeldWithEarlierMember();

    recordBatch(List.of(hostRecord(ALPHA, ObjectGroupHostRecord.Kind.RENAMED)));

    assertThat(announced)
        .containsExactly(
            announcement(1, new ObjectGroupOperation.Group(alpha(ObjectGroupState.ACTIVE))));
  }

  /** A create that found its group as it was, or a delete that found nothing, changes nothing. */
  @Test
  void aRepeatedCreateOrADeleteOfNoGroupAnnouncesNothingAndKeepsTheRevision() {
    givenHeldWithEarlierMember();

    recordBatch(
        List.of(
            new ObjectGroupHostRecord(SOURCE, ALPHA, ObjectGroupHostRecord.Kind.REPEATED),
            new ObjectGroupHostRecord(SOURCE, UNHELD, ObjectGroupHostRecord.Kind.ALREADY_DELETED)));

    assertThat(announced).isEmpty();
    assertThat(revision()).isZero();
  }

  /**
   * A browser that applies every announcement, in revision order, to an empty state holds what a
   * snapshot read at the end holds, however a source's Group Changes and the host's creates,
   * renames and deletes mix, and however they split into batches. The host commits a create, rename
   * or delete before its record can be read, possibly batches ahead of the processor, and a commit
   * can fail after its record was sent: the committed rows decide. Every revision is announced, so
   * the announced revisions run from 1 without a gap.
   */
  @Test
  void announcementsAppliedInRevisionOrderRebuildTheSnapshot() {
    var random = new Random(STREAM_SEED);
    for (var run = 0; run < STREAM_COUNT; run++) {
      clear();
      var batches = batches(stream(random), random);
      var hostLead = random.nextInt(HOST_LEAD_LIMIT + 1);

      var committed = 0;
      for (var index = 0; index < batches.size(); index++) {
        for (; committed <= Math.min(index + hostLead, batches.size() - 1); committed++) {
          batches.get(committed).forEach(this::commitAsHost);
        }
        recordBatch(batches.get(index).stream().map(Sent::message).toList());
      }

      var description = "The host " + hostLead + " batches ahead of " + batches;
      assertThat(announced)
          .as(description)
          .extracting(ObjectGroupAnnouncement::revision)
          .isEqualTo(LongStream.rangeClosed(1, announced.size()).boxed().toList());
      assertThat(replayed(announced)).as(description).isEqualTo(snapshot());
    }
  }

  /**
   * A browser that subscribes partway through a stream holds the snapshot read then, which may
   * already show the host's commits the processor has not recorded yet. Applying the announcements
   * above the snapshot's revision on top of it gives what a snapshot read at the end holds, also
   * when a batch is recorded a second time, as a retried poll records it.
   */
  @Test
  void announcementsAboveAMidStreamSnapshotRebuildTheEndSnapshot() {
    var random = new Random(STREAM_SEED);
    var joins = new Random(JOIN_SEED);
    for (var run = 0; run < STREAM_COUNT; run++) {
      clear();
      var batches = batches(stream(random), random);
      var hostLead = random.nextInt(HOST_LEAD_LIMIT + 1);
      var joinAt = joins.nextInt(batches.size() + 1);
      var retried = new ArrayList<Integer>();

      Joined joined = null;
      var committed = 0;
      for (var index = 0; index < batches.size(); index++) {
        for (; committed <= Math.min(index + hostLead, batches.size() - 1); committed++) {
          batches.get(committed).forEach(this::commitAsHost);
        }
        if (index == joinAt) {
          joined = new Joined(snapshot(), revision());
        }
        var batch = batches.get(index).stream().map(Sent::message).toList();
        recordBatch(batch);
        if (joins.nextInt(RETRY_ODDS) == 0) {
          retried.add(index);
          recordBatch(batch);
        }
      }
      if (joined == null) {
        joined = new Joined(snapshot(), revision());
      }

      var description =
          "The host "
              + hostLead
              + " batches ahead of "
              + batches
              + ", joined before batch "
              + joinAt
              + ", batches recorded again "
              + retried;
      assertThat(announced)
          .as(description)
          .extracting(ObjectGroupAnnouncement::revision)
          .isEqualTo(LongStream.rangeClosed(1, announced.size()).boxed().toList());
      assertThat(replayed(joined.held(), joined.revision(), announced))
          .as(description)
          .isEqualTo(snapshot());
    }
  }

  /** The snapshot a browser read when it subscribed, and the revision it holds with it. */
  private record Joined(Held held, long revision) {}

  /** What a browser holds of the source's Object Groups. */
  private record Held(Map<String, ObjectGroup> groups, Map<String, Set<String>> members) {}

  /** A message of the stream, and for one of the host's records whether the host's commit held. */
  private record Sent(ObjectGroupMessage message, boolean commits) {}

  /**
   * A random stream of the source's messages, in which the host's records follow what the host
   * holds: a create makes a new group only under a key without one, and a delete deletes one only
   * if there.
   */
  private static List<Sent> stream(Random random) {
    var live = new HashSet<String>();
    var stream = new ArrayList<Sent>();
    for (var index = 0; index < STREAM_LENGTH; index++) {
      var key = STREAM_KEYS.get(random.nextInt(STREAM_KEYS.size()));
      var objectId = STREAM_OBJECTS.get(random.nextInt(STREAM_OBJECTS.size()));
      var commits = random.nextInt(FAILED_COMMIT_ODDS) != 0;
      stream.add(
          switch (random.nextInt(STREAM_MESSAGE_KINDS)) {
            case 0 -> sent(GroupChange.join(objectId, key));
            case 1 -> sent(GroupChange.leave(objectId, key));
            case 2 -> sent(GroupChange.retire(key));
            case 3 -> sent(GroupChange.members(key, someObjects(random)));
            case 4 -> {
              var madeNew = !live.contains(key);
              if (madeNew && commits) {
                live.add(key);
              }
              yield new Sent(hostRecord(key, created(madeNew, random)), commits);
            }
            case 5 ->
                // The host renames only a group it holds; for a key without one, the upstream
                // retires
                // it.
                live.contains(key)
                    ? new Sent(hostRecord(key, ObjectGroupHostRecord.Kind.RENAMED), commits)
                    : sent(GroupChange.retire(key));
            default -> {
              var found = live.contains(key);
              if (found && commits) {
                live.remove(key);
              }
              yield new Sent(
                  hostRecord(
                      key,
                      found
                          ? ObjectGroupHostRecord.Kind.DELETED
                          : ObjectGroupHostRecord.Kind.ALREADY_DELETED),
                  commits);
            }
          });
    }
    return stream;
  }

  private static Sent sent(GroupChange change) {
    return new Sent(changes(change), true);
  }

  /** A create found a group there either retired or not, which the processor treats alike. */
  private static ObjectGroupHostRecord.Kind created(boolean madeNew, Random random) {
    if (madeNew) {
      return ObjectGroupHostRecord.Kind.CREATED;
    }
    return random.nextBoolean()
        ? ObjectGroupHostRecord.Kind.REACTIVATED
        : ObjectGroupHostRecord.Kind.REPEATED;
  }

  private static Set<String> someObjects(Random random) {
    var objects = new HashSet<String>();
    STREAM_OBJECTS.forEach(
        objectId -> {
          if (random.nextBoolean()) {
            objects.add(objectId);
          }
        });
    return objects;
  }

  private static List<List<Sent>> batches(List<Sent> stream, Random random) {
    var batches = new ArrayList<List<Sent>>();
    var batch = new ArrayList<Sent>();
    for (var message : stream) {
      if (!batch.isEmpty() && random.nextInt(BATCH_BREAK_ODDS) == 0) {
        batches.add(batch);
        batch = new ArrayList<>();
      }
      batch.add(message);
    }
    batches.add(batch);
    return batches;
  }

  /**
   * What the host committed with the record, if its commit held: a new group, the group renamed, or
   * the group deleted.
   */
  private void commitAsHost(Sent sent) {
    if (!sent.commits() || !(sent.message() instanceof ObjectGroupHostRecord hostRecord)) {
      return;
    }
    switch (hostRecord.kind()) {
      case CREATED -> holdGroup(hostRecord.groupKey());
      case DELETED ->
          jdbcTemplate.update(
              "UPDATE geo.object_group SET deleted_at = now()" + LIVE_GROUP_OF_KEY,
              SOURCE,
              hostRecord.groupKey());
      case RENAMED ->
          jdbcTemplate.update(
              "UPDATE geo.object_group SET name = name || ?" + LIVE_GROUP_OF_KEY,
              RENAME_SUFFIX,
              SOURCE,
              hostRecord.groupKey());
      case REACTIVATED, REPEATED, ALREADY_DELETED -> {
        // The host changed no row.
      }
    }
  }

  /** The announcements applied to an empty state, as a browser that held nothing applies them. */
  private static Held replayed(List<ObjectGroupAnnouncement> announcements) {
    return replayed(new Held(Map.of(), Map.of()), 0, announcements);
  }

  /**
   * The announcements applied on top of a snapshot at a revision, as the websocket README tells a
   * browser to apply them: none at or below the revision it holds, and {@code emptied}, {@code
   * joined} and {@code left} naming a group it does not hold ignored. {@code members} always
   * replaces what is held under its key, so one sent without its group shows.
   */
  private static Held replayed(
      Held snapshot, long revision, List<ObjectGroupAnnouncement> announcements) {
    var groups = new TreeMap<String, ObjectGroup>(snapshot.groups());
    var members = new TreeMap<String, Set<String>>();
    snapshot.members().forEach((key, objectIds) -> members.put(key, new TreeSet<>(objectIds)));
    for (var announcement : announcements) {
      if (announcement.revision() <= revision) {
        continue;
      }
      for (var operation : announcement.operations()) {
        switch (operation) {
          case ObjectGroupOperation.Group(var group) -> groups.put(group.key(), group);
          case ObjectGroupOperation.GroupRemoved(var key) -> {
            groups.remove(key);
            members.remove(key);
          }
          case ObjectGroupOperation.Members(var key, var objectIds) ->
              members.put(key, new TreeSet<>(objectIds));
          case ObjectGroupOperation.Emptied(var key) -> members.remove(key);
          case ObjectGroupOperation.Joined(var objectId, var key) -> {
            if (groups.containsKey(key)) {
              members.computeIfAbsent(key, _ -> new TreeSet<>()).add(objectId);
            }
          }
          case ObjectGroupOperation.Left(var objectId, var key) -> {
            if (members.containsKey(key)) {
              members.get(key).remove(objectId);
            }
          }
        }
      }
    }
    members.values().removeIf(Set::isEmpty);
    return new Held(groups, members);
  }

  /** The source's live groups and their Memberships, as the snapshot reads them. */
  private Held snapshot() {
    var groups = new TreeMap<String, ObjectGroup>();
    jdbcTemplate.query(
        """
        SELECT objectGroup.id, objectGroup.group_key, objectGroup.name, objectGroup.locked,
               EXISTS (
                 SELECT 1 FROM geo.object_group_observation gone
                 WHERE gone.source = objectGroup.source AND gone.group_key = objectGroup.group_key
               ) AS gone
        FROM geo.object_group objectGroup
        WHERE objectGroup.source = ? AND objectGroup.deleted_at IS NULL
        """,
        row -> {
          groups.put(
              row.getString(GROUP_KEY_COLUMN),
              new ObjectGroup(
                  row.getObject("id", UUID.class),
                  row.getString(GROUP_KEY_COLUMN),
                  row.getString("name"),
                  ObjectGroupState.of(row.getBoolean("gone")),
                  row.getBoolean("locked")));
        },
        SOURCE);
    var members = new TreeMap<String, Set<String>>();
    rows()
        .members()
        .forEach(
            (objectId, keys) ->
                keys.stream()
                    .filter(groups::containsKey)
                    .forEach(
                        key -> members.computeIfAbsent(key, _ -> new TreeSet<>()).add(objectId)));
    return new Held(groups, members);
  }

  private void givenHeldWithEarlierMember() {
    given(new StreamCase("held", true, false, true, List.of(), new Rows(Map.of(), false)));
    jdbcTemplate.update(
        "INSERT INTO geo.object_group_membership (source, group_key, object_id) VALUES (?, ?, ?)",
        SOURCE,
        ALPHA,
        EARLIER_MEMBER);
  }

  private long revision() {
    return jdbcTemplate
        .queryForList(
            "SELECT revision FROM geo.object_group_revision WHERE source = ?", Long.class, SOURCE)
        .stream()
        .findFirst()
        .orElse(0L);
  }

  private ObjectGroup alpha(ObjectGroupState state) {
    var id =
        jdbcTemplate.queryForObject(
            "SELECT id FROM geo.object_group WHERE source = ? AND group_key = ?",
            UUID.class,
            SOURCE,
            ALPHA);
    return new ObjectGroup(id, ALPHA, HELD_NAME, state, true);
  }

  private static ObjectGroupAnnouncement announcement(
      long revision, ObjectGroupOperation... operations) {
    return new ObjectGroupAnnouncement(SOURCE, revision, List.of(operations));
  }

  /** Records the batch, then announces what it changed, as the raw batch recorder does. */
  private void recordBatch(List<ObjectGroupMessage> batch) {
    recorder.announce(recorder.recordBatch(batch).announcements());
  }

  private void given(StreamCase stream) {
    clear();
    if (stream.held()) {
      holdGroup(ALPHA);
    }
    if (stream.goneBefore()) {
      jdbcTemplate.update(
          "INSERT INTO geo.object_group_observation (source, group_key, gone_upstream_at)"
              + " VALUES (?, ?, now())",
          SOURCE,
          ALPHA);
    }
  }

  /** A group the host holds under the key, as the host creates it. */
  private void holdGroup(String key) {
    jdbcTemplate.update(HOLD_GROUP_SQL, SOURCE, key, HELD_NAME);
  }

  private void clear() {
    jdbcTemplate.execute("TRUNCATE TABLE geo.object_group_membership");
    jdbcTemplate.execute("TRUNCATE TABLE geo.object_group_observation");
    jdbcTemplate.execute("TRUNCATE TABLE geo.object_group");
    jdbcTemplate.execute("TRUNCATE TABLE geo.object_group_revision");
    announced.clear();
  }

  private Rows rows() {
    var members = new LinkedHashMap<String, Set<String>>();
    jdbcTemplate.query(
        "SELECT object_id, group_key FROM geo.object_group_membership WHERE source = ?",
        row -> {
          members
              .computeIfAbsent(row.getString(OBJECT_ID_COLUMN), _ -> new LinkedHashSet<>())
              .add(row.getString(GROUP_KEY_COLUMN));
        },
        SOURCE);
    var gone =
        jdbcTemplate.queryForObject(
                "SELECT count(*) FROM geo.object_group_observation"
                    + " WHERE source = ? AND group_key = ?",
                Integer.class,
                SOURCE,
                ALPHA)
            == 1;
    return new Rows(members, gone);
  }

  private static ObjectGroupMessage join(String objectId) {
    return joinReportedBy(INTEGRATION_ID, objectId);
  }

  private static ObjectGroupMessage joinReportedBy(UUID integrationId, String objectId) {
    return new ReportedGroupChanges(
        SOURCE, integrationId, List.of(GroupChange.join(objectId, ALPHA)));
  }

  private static ObjectGroupMessage members(String... objectIds) {
    return new ReportedGroupChanges(
        SOURCE, INTEGRATION_ID, List.of(GroupChange.members(ALPHA, Set.of(objectIds))));
  }

  private static ObjectGroupMessage retire() {
    return new ReportedGroupChanges(SOURCE, INTEGRATION_ID, List.of(GroupChange.retire(ALPHA)));
  }

  /** A live source bound to Native, whose mapper reports the streams. */
  private void seedSource() {
    NativeIntegrationFixture.seed(jdbcTemplate);
    jdbcTemplate.update(
        """
        INSERT INTO profiles.mapper (id, qualifier, integration_id)
        VALUES (?, 'INGRESS'::profiles.mapper_qualifier, ?) ON CONFLICT DO NOTHING
        """,
        MAPPER_ID,
        INTEGRATION_ID);
    jdbcTemplate.update(
        """
        INSERT INTO profiles.data_mapper
          (id, version, name, description, editable, mapper, archived)
        VALUES (?, 1, 'Recording fixture', 'Fixture', false, CAST('null' AS jsonb), false)
        ON CONFLICT DO NOTHING
        """,
        MAPPER_ID);
    jdbcTemplate.update(
        """
        INSERT INTO profiles.data_source
          (id, name, ingress_mapper_id, connection_spec, integration_id,
           connection_schema_version)
        VALUES (?, 'Recording fixture source', ?, CAST('{}' AS jsonb), ?, ?)
        ON CONFLICT (id) DO NOTHING
        """,
        SOURCE,
        MAPPER_ID,
        INTEGRATION_ID,
        NativeIntegrationFixture.CONNECTION_SCHEMA.schemaVersion());
  }

  private static ObjectGroupMessage changes(GroupChange change) {
    return new ReportedGroupChanges(SOURCE, INTEGRATION_ID, List.of(change));
  }

  private static ObjectGroupHostRecord hostRecord(String key, ObjectGroupHostRecord.Kind kind) {
    return new ObjectGroupHostRecord(SOURCE, key, kind);
  }

  private static ObjectGroupMessage deleted() {
    return new ObjectGroupHostRecord(SOURCE, ALPHA, ObjectGroupHostRecord.Kind.DELETED);
  }

  private static ObjectGroupMessage reactivated() {
    return new ObjectGroupHostRecord(SOURCE, ALPHA, ObjectGroupHostRecord.Kind.REACTIVATED);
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
