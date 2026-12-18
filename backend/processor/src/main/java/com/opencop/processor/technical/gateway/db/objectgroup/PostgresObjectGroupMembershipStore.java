// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.technical.gateway.db.objectgroup;

import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.processor.business.model.objectgroup.GroupMembers;
import com.opencop.processor.business.model.objectgroup.GroupWideChange;
import com.opencop.processor.business.model.objectgroup.HeldObjectGroup;
import com.opencop.processor.business.model.objectgroup.MembershipChange;
import com.opencop.processor.business.model.objectgroup.RecordedStep;
import com.opencop.processor.business.model.objectgroup.RecordedSteps;
import com.opencop.processor.ports.gateway.objectgroup.ObjectGroupMembershipStore;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/**
 * Records memberships with set-based statements, one per kind of change, whatever the batch's size.
 * JPA won't work here: it can neither insert only what is absent nor bind a batch's key tuples to
 * one statement.
 *
 * <p>Two rules are kept here rather than in a policy, so they hold atomically with the writes they
 * guard, inside one transaction: a group is recorded gone upstream only while the host holds it,
 * and a join to a group recorded gone is not recorded, the record being read in the same
 * transaction that writes it.
 *
 * <p>Each source is held through the host's write guard for the transaction before any membership
 * is touched. The host archives a source, or moves its connection to another integration, holding
 * its row lock from the start and then deletes its memberships, so a batch racing either waits for
 * it, and its steps are asked for with the source as it left it, or runs first and has its
 * memberships removed by it.
 */
@Repository
public class PostgresObjectGroupMembershipStore implements ObjectGroupMembershipStore {

  // Ends the memberships of each ending group, but those its member list keeps, and forgets the
  // groups no longer gone, in one statement. Forgetting a group here, in the source's own order,
  // undoes a report of it gone that arrived before the host deleted or created it again. Recording
  // a group gone is a statement of its own, run after this one: see RECORD_GONE_SQL. Each group
  // returned ended some memberships or was forgotten, as its ENDED_SOME_COLUMN says. A group a
  // member list trimmed also returns the objects whose memberships ended, one by one, and so does
  // one whose every membership a member list hiding what it leaves out ended; any other group whose
  // every membership ended returns none, as a retirement's objects are not needed one by one.
  //
  // JPA won't work here: both deletes match the batch's key tuples, bound as unnest arrays, in
  // data-modifying CTEs, and RETURNING reports which rows each removed.
  private static final String END_GROUPS_SQL =
      """
      WITH kept AS (
        SELECT *
        FROM unnest(?::uuid[], ?::varchar[], ?::varchar[]) AS kept(source, group_key, object_id)
      ), hiding AS (
        SELECT * FROM unnest(?::uuid[], ?::varchar[]) AS hiding(source, group_key)
      ), ended AS (
        DELETE FROM geo.object_group_membership membership
        USING unnest(?::uuid[], ?::varchar[]) AS ending(source, group_key)
        WHERE membership.source = ending.source
          AND membership.group_key = ending.group_key
          AND NOT EXISTS (
            SELECT 1 FROM kept
            WHERE kept.source = membership.source
              AND kept.group_key = membership.group_key
              AND kept.object_id = membership.object_id
          )
        RETURNING membership.source, membership.group_key, membership.object_id
      ), forgotten AS (
        DELETE FROM geo.object_group_observation observation
        USING unnest(?::uuid[], ?::varchar[]) AS cleared(source, group_key)
        WHERE observation.source = cleared.source
          AND observation.group_key = cleared.group_key
        RETURNING observation.source, observation.group_key
      )
      SELECT ended.source, ended.group_key, true AS ended_some,
             array_agg(ended.object_id) FILTER (
               WHERE EXISTS (
                 SELECT 1 FROM kept
                 WHERE kept.source = ended.source AND kept.group_key = ended.group_key
               ) OR EXISTS (
                 SELECT 1 FROM hiding
                 WHERE hiding.source = ended.source AND hiding.group_key = ended.group_key
               )
             ) AS ended_objects
      FROM ended
      GROUP BY ended.source, ended.group_key
      UNION ALL
      SELECT source, group_key, false AS ended_some, NULL::varchar[] AS ended_objects
      FROM forgotten
      """;

  private static final String SOURCE_COLUMN = "source";
  private static final String GROUP_KEY_COLUMN = "group_key";
  private static final String OBJECT_ID_COLUMN = "object_id";
  private static final String MEMBER_COLUMN = "member";
  private static final String ID_COLUMN = "id";
  private static final String NAME_COLUMN = "name";
  private static final String LOCKED_COLUMN = "locked";
  private static final String GONE_COLUMN = "gone";
  private static final String REVISION_COLUMN = "revision";
  private static final String ENDED_SOME_COLUMN = "ended_some";
  private static final String ENDED_OBJECTS_COLUMN = "ended_objects";

  // A separate statement from the one forgetting groups, so a group forgotten and then retired in
  // one step is recorded gone again: one statement's parts all see the rows as it started. A group
  // already recorded gone keeps its first time. A group is recorded gone only while the host holds
  // it: what the upstream reports of keys no integration created is not kept, so the record stays
  // within the groups a connection may have, and a report that trails the host's deletion leaves
  // nothing behind. A deleted group is kept only as a record, so the host no longer holds it.
  //
  // JPA won't work here: it inserts only the batch's absent rows, with ON CONFLICT DO NOTHING, and
  // RETURNING reports which were new.
  private static final String RECORD_GONE_SQL =
      """
      INSERT INTO geo.object_group_observation (source, group_key, gone_upstream_at)
      SELECT gone.source, gone.group_key, now()
      FROM unnest(?::uuid[], ?::varchar[]) AS gone(source, group_key)
      WHERE EXISTS (
        SELECT 1 FROM geo.object_group held
        WHERE held.source = gone.source AND held.group_key = gone.group_key
          AND held.deleted_at IS NULL
      )
      ON CONFLICT (source, group_key) DO NOTHING
      RETURNING source, group_key
      """;

  // Joins are inserted and leaves deleted from the same array-bound set of net changes. A step
  // never both joins and leaves one membership, so the two halves cannot conflict. A join to a
  // group recorded gone is skipped, read after the step's own group-wide changes, so a retirement
  // and a later join give the same memberships whether they share a batch or not. Only the joins
  // and leaves that changed a row are returned, in the order the step listed them.
  //
  // JPA won't work here: the joins and leaves are one set-based statement over the batch's
  // unnest-bound tuples, with ON CONFLICT DO NOTHING, and RETURNING reports only what changed.
  private static final String APPLY_SQL =
      """
      WITH changes AS (
        SELECT *
        FROM unnest(?::uuid[], ?::varchar[], ?::varchar[], ?::boolean[])
          WITH ORDINALITY AS change(source, group_key, object_id, member, position)
      ), joined AS (
        INSERT INTO geo.object_group_membership (source, group_key, object_id)
        SELECT change.source, change.group_key, change.object_id FROM changes change
        WHERE change.member
          AND NOT EXISTS (
            SELECT 1 FROM geo.object_group_observation gone
            WHERE gone.source = change.source AND gone.group_key = change.group_key
          )
        ON CONFLICT DO NOTHING
        RETURNING source, group_key, object_id
      ), ended AS (
        DELETE FROM geo.object_group_membership membership
        USING changes change
        WHERE NOT change.member
          AND membership.source = change.source
          AND membership.group_key = change.group_key
          AND membership.object_id = change.object_id
        RETURNING membership.source, membership.group_key, membership.object_id
      ), applied AS (
        SELECT source, group_key, object_id, true AS member FROM joined
        UNION ALL
        SELECT source, group_key, object_id, false AS member FROM ended
      )
      SELECT change.source, change.group_key, change.object_id, change.member
      FROM applied
      JOIN changes change
        ON change.source = applied.source
       AND change.group_key = applied.group_key
       AND change.object_id = applied.object_id
       AND change.member = applied.member
      ORDER BY change.position
      """;

  // The groups among those the steps touched that the host holds and has not deleted, and whether
  // each is recorded gone once the steps applied. Read under the share lock, so a row is as the
  // host committed it: the host changes a source's groups holding its row lock for update.
  //
  // JPA won't work here: JPQL cannot bind the batch's key tuples as one parameter; unnest joins
  // them in one statement.
  private static final String HELD_GROUPS_SQL =
      """
      SELECT objectGroup.id, objectGroup.source, objectGroup.group_key, objectGroup.name,
             objectGroup.locked,
             EXISTS (
               SELECT 1 FROM geo.object_group_observation observation
               WHERE observation.source = objectGroup.source
                 AND observation.group_key = objectGroup.group_key
             ) AS gone
      FROM geo.object_group objectGroup
      JOIN unnest(?::uuid[], ?::varchar[]) AS touched(source, group_key)
        ON touched.source = objectGroup.source AND touched.group_key = objectGroup.group_key
      WHERE objectGroup.deleted_at IS NULL
      """;

  // The Memberships recorded for the groups the host created, read once every step applied.
  //
  // JPA won't work here: as in HELD_GROUPS_SQL, the batch's key tuples are joined through unnest.
  private static final String MEMBERS_SQL =
      """
      SELECT membership.source, membership.group_key, membership.object_id
      FROM geo.object_group_membership membership
      JOIN unnest(?::uuid[], ?::varchar[]) AS created(source, group_key)
        ON created.source = membership.source AND created.group_key = membership.group_key
      ORDER BY membership.object_id
      """;

  // Raises the revision of each source the steps changed, once per transaction. The row lock the
  // upsert takes holds until commit, so two transactions take a source's revisions one after the
  // other; sources are counted in a fixed order, so two never wait on each other crosswise.
  //
  // JPA won't work here: one INSERT ... ON CONFLICT DO UPDATE raises every source's revision, in
  // that order, and RETURNING reports each new one.
  private static final String NEXT_REVISIONS_SQL =
      """
      INSERT INTO geo.object_group_revision (source, revision)
      SELECT changed.source, 1
      FROM unnest(?::uuid[]) AS changed(source)
      ORDER BY changed.source
      ON CONFLICT (source) DO UPDATE SET revision = object_group_revision.revision + 1
      RETURNING source, revision
      """;

  private static final String UUID_ARRAY_TYPE = "uuid";
  private static final String VARCHAR_ARRAY_TYPE = "varchar";
  private static final String BOOLEAN_ARRAY_TYPE = "boolean";

  private final JdbcTemplate jdbcTemplate;
  private final ConnectionWriteGuard guard;

  public PostgresObjectGroupMembershipStore(JdbcTemplate jdbcTemplate, ConnectionWriteGuard guard) {
    this.jdbcTemplate = jdbcTemplate;
    this.guard = guard;
  }

  @Override
  @Transactional
  public RecordedSteps recordSteps(Set<UUID> sources, BatchSteps steps) {
    var held = new LinkedHashMap<UUID, Optional<HeldConnection>>();
    sources.forEach(source -> held.put(source, guard.hold(source)));
    var recordedSteps = new ArrayList<RecordedStep>();
    for (var step : steps.given(held)) {
      var changedGroups = ChangedGroups.NONE;
      if (!step.groupWideChanges().isEmpty()) {
        changedGroups = changeGroups(step.groupWideChanges());
      }
      var memberships = new ArrayList<>(changedGroups.endedOneByOne());
      if (!step.memberships().isEmpty()) {
        memberships.addAll(apply(step.memberships()));
      }
      recordedSteps.add(
          new RecordedStep(changedGroups.changes(), memberships, changedGroups.leftOutToHide()));
    }
    var touched = touchedGroups(recordedSteps);
    return new RecordedSteps(
        recordedSteps,
        heldGroups(touched),
        members(createdGroups(recordedSteps)),
        nextRevisions(changedSources(touched)));
  }

  /**
   * What changing whole groups did.
   *
   * @param endedOneByOne the memberships a member list ended, of the objects it left out
   * @param leftOutToHide the memberships ended in the groups whose first ending was a member list
   *     asking to hide what it leaves orphaned
   */
  private record ChangedGroups(
      List<GroupWideChange> changes,
      List<MembershipChange> endedOneByOne,
      List<MembershipChange> leftOutToHide) {

    static final ChangedGroups NONE = new ChangedGroups(List.of(), List.of(), List.of());
  }

  /** Every group a step changed, as a whole or one membership at a time. */
  private static Set<Group> touchedGroups(List<RecordedStep> steps) {
    var touched = new LinkedHashSet<Group>();
    for (var step : steps) {
      step.groupWideChanges().stream()
          .filter(GroupWideChange::changedAnything)
          .forEach(change -> touched.add(Group.of(change)));
      step.memberships()
          .forEach(
              membership -> touched.add(new Group(membership.source(), membership.groupKey())));
    }
    return touched;
  }

  /** Every group whose row was created in the steps. */
  private static Set<Group> createdGroups(List<RecordedStep> steps) {
    var created = new LinkedHashSet<Group>();
    for (var step : steps) {
      step.groupWideChanges().stream()
          .filter(change -> change.row().created())
          .forEach(change -> created.add(Group.of(change)));
    }
    return created;
  }

  /** The Memberships recorded for each of the groups, none left out. */
  private List<GroupMembers> members(Set<Group> groups) {
    if (groups.isEmpty()) {
      return List.of();
    }
    var members = new LinkedHashMap<Group, List<String>>();
    groups.forEach(group -> members.put(group, new ArrayList<>()));
    var keys = new GroupKeys();
    groups.forEach(keys::add);
    jdbcTemplate.query(
        connection -> {
          var statement = connection.prepareStatement(MEMBERS_SQL);
          keys.bind(connection, statement, 1);
          return statement;
        },
        row -> {
          members.get(Group.of(row)).add(row.getString(OBJECT_ID_COLUMN));
        });
    return members.entrySet().stream()
        .map(
            group ->
                new GroupMembers(
                    group.getKey().source(), group.getKey().groupKey(), group.getValue()))
        .toList();
  }

  private static Set<UUID> changedSources(Set<Group> touched) {
    var sources = new LinkedHashSet<UUID>();
    touched.forEach(group -> sources.add(group.source()));
    return sources;
  }

  private List<HeldObjectGroup> heldGroups(Set<Group> touched) {
    if (touched.isEmpty()) {
      return List.of();
    }
    var keys = new GroupKeys();
    touched.forEach(keys::add);
    return jdbcTemplate.query(
        connection -> {
          var statement = connection.prepareStatement(HELD_GROUPS_SQL);
          keys.bind(connection, statement, 1);
          return statement;
        },
        (row, _) ->
            new HeldObjectGroup(
                row.getObject(SOURCE_COLUMN, UUID.class),
                row.getObject(ID_COLUMN, UUID.class),
                row.getString(GROUP_KEY_COLUMN),
                row.getString(NAME_COLUMN),
                row.getBoolean(LOCKED_COLUMN),
                ObjectGroupState.of(row.getBoolean(GONE_COLUMN))));
  }

  private Map<UUID, Long> nextRevisions(Set<UUID> sources) {
    var revisions = new HashMap<UUID, Long>();
    if (sources.isEmpty()) {
      return revisions;
    }
    jdbcTemplate.query(
        connection -> {
          var statement = connection.prepareStatement(NEXT_REVISIONS_SQL);
          statement.setArray(1, connection.createArrayOf(UUID_ARRAY_TYPE, sources.toArray()));
          return statement;
        },
        row -> {
          revisions.put(row.getObject(SOURCE_COLUMN, UUID.class), row.getLong(REVISION_COLUMN));
        });
    return revisions;
  }

  /**
   * Changes whole groups, and returns each change as it took effect, with the memberships a member
   * list ended. Ending runs before recording gone: see RECORD_GONE_SQL.
   */
  private ChangedGroups changeGroups(List<GroupWideChange> changes) {
    var ending = new GroupKeys();
    var kept = new KeptMembers();
    var hiding = new GroupKeys();
    var cleared = new GroupKeys();
    var gone = new GroupKeys();
    for (var change : changes) {
      if (change.endsMemberships()) {
        ending.add(change);
        kept.add(change);
      }
      if (change.hidesLeftOut()) {
        hiding.add(change);
      }
      if (change.clearsGone()) {
        cleared.add(change);
      }
      if (change.recordsGone()) {
        gone.add(change);
      }
    }
    var endedGroups =
        ending.isEmpty() && cleared.isEmpty()
            ? EndedGroups.NONE
            : endGroups(kept, hiding, ending, cleared);
    var recordedGone = gone.isEmpty() ? Set.<Group>of() : recordGone(gone);
    return tookEffect(changes, endedGroups, recordedGone);
  }

  /** Runs END_GROUPS_SQL: the memberships each group ended, and the groups it forgot gone. */
  private EndedGroups endGroups(
      KeptMembers kept, GroupKeys hiding, GroupKeys ending, GroupKeys cleared) {
    var ended = new HashMap<Group, List<String>>();
    var forgotten = new HashSet<Group>();
    jdbcTemplate.query(
        connection -> {
          var statement = connection.prepareStatement(END_GROUPS_SQL);
          kept.bind(connection, statement, 1);
          hiding.bind(connection, statement, 4);
          ending.bind(connection, statement, 6);
          cleared.bind(connection, statement, 8);
          return statement;
        },
        row -> {
          if (row.getBoolean(ENDED_SOME_COLUMN)) {
            ended.put(Group.of(row), endedObjects(row));
          } else {
            forgotten.add(Group.of(row));
          }
        });
    return new EndedGroups(ended, forgotten);
  }

  /** Runs RECORD_GONE_SQL: the groups it recorded gone. */
  private Set<Group> recordGone(GroupKeys gone) {
    var recordedGone = new HashSet<Group>();
    jdbcTemplate.query(
        connection -> {
          var statement = connection.prepareStatement(RECORD_GONE_SQL);
          gone.bind(connection, statement, 1);
          return statement;
        },
        row -> {
          recordedGone.add(Group.of(row));
        });
    return recordedGone;
  }

  /**
   * Each change as the statements carried it out, in the changes' order, with the memberships a
   * member list ended, one by one, in object id order, and every membership ended in a group whose
   * first ending was a member list hiding what it leaves orphaned.
   */
  private static ChangedGroups tookEffect(
      List<GroupWideChange> changes, EndedGroups endedGroups, Set<Group> recordedGone) {
    var tookEffect = new ArrayList<GroupWideChange>();
    var endedOneByOne = new ArrayList<MembershipChange>();
    var leftOutToHide = new ArrayList<MembershipChange>();
    for (var change : changes) {
      var group = Group.of(change);
      var endedSome = change.endsMemberships() && endedGroups.ended().containsKey(group);
      tookEffect.add(
          new GroupWideChange(
              change.source(),
              change.groupKey(),
              endedSome,
              endedSome ? change.keptMembers() : Set.of(),
              endedGroups.forgotten().contains(group),
              recordedGone.contains(group),
              change.row(),
              endedSome && change.hidesLeftOut()));
      if (!endedSome) {
        continue;
      }
      var ended =
          endedGroups.ended().get(group).stream()
              .sorted()
              .map(
                  objectId ->
                      new MembershipChange(change.source(), change.groupKey(), objectId, false))
              .toList();
      // A change ending every membership of its group, an empty member list's included, counts as
      // one change, not one per membership.
      if (!change.endsEveryMembership()) {
        endedOneByOne.addAll(ended);
      }
      if (change.hidesLeftOut()) {
        leftOutToHide.addAll(ended);
      }
    }
    return new ChangedGroups(tookEffect, endedOneByOne, leftOutToHide);
  }

  /**
   * What END_GROUPS_SQL did.
   *
   * @param ended per group that ended some memberships, the objects ended when a member list
   *     trimmed it or its first ending was one hiding what it leaves orphaned; none for another
   *     group whose every membership ended
   * @param forgotten the groups no longer recorded gone
   */
  private record EndedGroups(Map<Group, List<String>> ended, Set<Group> forgotten) {

    static final EndedGroups NONE = new EndedGroups(Map.of(), Set.of());
  }

  /**
   * The objects a member list's trim, or one hiding what it leaves orphaned, ended; none for
   * another group whose every membership ended.
   */
  private static List<String> endedObjects(ResultSet row) throws SQLException {
    var array = row.getArray(ENDED_OBJECTS_COLUMN);
    if (array == null) {
      return List.of();
    }
    try {
      return List.of((String[]) array.getArray());
    } finally {
      array.free();
    }
  }

  /** A group as the observation statements return it. */
  private record Group(UUID source, String groupKey) {

    static Group of(GroupWideChange change) {
      return new Group(change.source(), change.groupKey());
    }

    static Group of(ResultSet row) throws SQLException {
      return new Group(row.getObject(SOURCE_COLUMN, UUID.class), row.getString(GROUP_KEY_COLUMN));
    }
  }

  /** Applies the net joins and leaves, and returns those that changed a row, in their order. */
  private List<MembershipChange> apply(Map<UUID, List<GroupChange>> changesBySource) {
    var rows = new MembershipRows();
    changesBySource.forEach(
        (source, changes) -> {
          for (var change : changes) {
            switch (change) {
              case GroupChange.Join(var objectId, var groupKey) ->
                  rows.add(source, groupKey, objectId, true);
              case GroupChange.Leave(var objectId, var groupKey) ->
                  rows.add(source, groupKey, objectId, false);
              case GroupChange.Retire _, GroupChange.Members _ ->
                  throw new IllegalStateException("Memberships hold only joins and leaves");
            }
          }
        });
    return jdbcTemplate.query(
        connection -> {
          var statement = connection.prepareStatement(APPLY_SQL);
          rows.bind(connection, statement);
          return statement;
        },
        (row, _) ->
            new MembershipChange(
                row.getObject(SOURCE_COLUMN, UUID.class),
                row.getString(GROUP_KEY_COLUMN),
                row.getString(OBJECT_ID_COLUMN),
                row.getBoolean(MEMBER_COLUMN)));
  }

  /** Net joins and leaves bound to a statement as four parallel arrays, a row per change. */
  private static final class MembershipRows {

    private final List<UUID> sources = new ArrayList<>();
    private final List<String> groupKeys = new ArrayList<>();
    private final List<String> objectIds = new ArrayList<>();
    private final List<Boolean> members = new ArrayList<>();

    void add(UUID source, String groupKey, String objectId, boolean member) {
      sources.add(source);
      groupKeys.add(groupKey);
      objectIds.add(objectId);
      members.add(member);
    }

    void bind(Connection connection, PreparedStatement statement) throws SQLException {
      statement.setArray(1, connection.createArrayOf(UUID_ARRAY_TYPE, sources.toArray()));
      statement.setArray(2, connection.createArrayOf(VARCHAR_ARRAY_TYPE, groupKeys.toArray()));
      statement.setArray(3, connection.createArrayOf(VARCHAR_ARRAY_TYPE, objectIds.toArray()));
      statement.setArray(4, connection.createArrayOf(BOOLEAN_ARRAY_TYPE, members.toArray()));
    }
  }

  /**
   * The members ending groups keep, bound to a statement as a sources, a keys and an object ids
   * array, in that order, a row per kept member.
   */
  private static final class KeptMembers {

    private final List<UUID> sources = new ArrayList<>();
    private final List<String> keys = new ArrayList<>();
    private final List<String> objectIds = new ArrayList<>();

    void add(GroupWideChange change) {
      for (var objectId : change.keptMembers()) {
        sources.add(change.source());
        keys.add(change.groupKey());
        objectIds.add(objectId);
      }
    }

    void bind(Connection connection, PreparedStatement statement, int firstIndex)
        throws SQLException {
      statement.setArray(firstIndex, connection.createArrayOf(UUID_ARRAY_TYPE, sources.toArray()));
      statement.setArray(
          firstIndex + 1, connection.createArrayOf(VARCHAR_ARRAY_TYPE, keys.toArray()));
      statement.setArray(
          firstIndex + 2, connection.createArrayOf(VARCHAR_ARRAY_TYPE, objectIds.toArray()));
    }
  }

  /** Groups bound to a statement as a sources array and a keys array, in that order. */
  private static final class GroupKeys {

    private final List<UUID> sources = new ArrayList<>();
    private final List<String> keys = new ArrayList<>();

    void add(GroupWideChange change) {
      add(Group.of(change));
    }

    void add(Group group) {
      sources.add(group.source());
      keys.add(group.groupKey());
    }

    boolean isEmpty() {
      return sources.isEmpty();
    }

    void bind(Connection connection, PreparedStatement statement, int firstIndex)
        throws SQLException {
      statement.setArray(firstIndex, connection.createArrayOf(UUID_ARRAY_TYPE, sources.toArray()));
      statement.setArray(
          firstIndex + 1, connection.createArrayOf(VARCHAR_ARRAY_TYPE, keys.toArray()));
    }
  }
}
