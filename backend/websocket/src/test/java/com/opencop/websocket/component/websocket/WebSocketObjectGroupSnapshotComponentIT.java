// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.component.websocket;

import static com.opencop.websocket.component.support.assertion.ObjectGroupFrames.assertObjectGroupSnapshotFrame;
import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.websocket.component.support.AbstractWebSocketComponentIT;
import com.opencop.websocket.component.support.fixture.RecordingBinaryWebSocketHandler;
import java.io.ByteArrayInputStream;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import java.util.zip.GZIPInputStream;
import opencop.core.proto.objectgroup.v1.ObjectGroupProtos.ObjectGroupInfo;
import opencop.core.proto.objectgroup.v1.ObjectGroupProtos.ObjectGroupMember;
import opencop.core.proto.objectgroup.v1.ObjectGroupProtos.ObjectGroupMembers;
import opencop.core.proto.objectgroup.v1.ObjectGroupProtos.ObjectGroupState;
import opencop.core.proto.objectgroup.v1.ObjectGroupProtos.ObjectGroupsSnapshot;
import opencop.core.proto.websocket.SocketProtos.SocketMessage;
import opencop.core.proto.websocket.SocketProtos.SocketMessage.MultiPayload;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.WebSocketSession;

/** The Object Group Snapshot a socket receives on the source's event topic when it subscribes. */
class WebSocketObjectGroupSnapshotComponentIT extends AbstractWebSocketComponentIT {

  // Enough UUID object ids to encode to over 1 MB uncompressed.
  private static final int LARGE_MEMBERSHIP_COUNT = 30_000;
  // The session's send buffer, past which queued frames close the session.
  private static final int SESSION_SEND_BUFFER_BYTES = 1024 * 1024;

  private static final long QUIET_WINDOW_MILLIS = 300;
  private static final String INSERT_MEMBERSHIP_SQL =
      "INSERT INTO geo.object_group_membership (source, group_key, object_id) VALUES (?, ?, ?)";

  @BeforeEach
  void clearObjectGroups() {
    jdbcTemplate.update("DELETE FROM geo.object_group_membership");
    jdbcTemplate.update("DELETE FROM geo.object_group_observation");
    jdbcTemplate.update("DELETE FROM geo.object_group");
    jdbcTemplate.update("DELETE FROM geo.object_group_revision");
  }

  @Test
  void aSubscribingSocketReceivesTheLiveGroupsTheirStateTheirMembersAndTheRevision()
      throws Exception {
    UUID sourceId = UUID.randomUUID();
    UUID alphaId = seedGroup(sourceId, "alpha", "Alpha", true, false);
    UUID bravoId = seedGroup(sourceId, "bravo", "Bravo", false, false);
    seedGroup(sourceId, "charlie", "Charlie", true, true);
    recordGoneUpstream(sourceId, "bravo");
    seedMembership(sourceId, "alpha", "object-2");
    seedMembership(sourceId, "alpha", "object-1");
    // A key Core does not hold, and a deleted group: their memberships are recorded, never sent.
    seedMembership(sourceId, "unheld", "object-1");
    seedMembership(sourceId, "charlie", "object-3");
    seedRevision(sourceId, 41);
    var handler = new RecordingBinaryWebSocketHandler();
    WebSocketSession session = fixture.connect(websocketUrl(), handler);
    seedActiveSourceAccess(sourceId, awaitCurrentUserId());

    fixture.send(session, fixture.subscribe(sourceId));

    var snapshot =
        ObjectGroupsSnapshot.parseFrom(awaitSnapshotFrame(handler, sourceId).getPayload());
    assertNoFurtherFrame(handler);
    assertThat(snapshot.getRevision()).isEqualTo(41);
    assertThat(snapshot.getPart()).isZero();
    assertThat(snapshot.getLast()).isTrue();
    assertThat(snapshot.getGroupsList())
        .containsExactly(
            group(alphaId, "alpha", "Alpha", true, ObjectGroupState.OBJECT_GROUP_STATE_ACTIVE),
            group(bravoId, "bravo", "Bravo", false, ObjectGroupState.OBJECT_GROUP_STATE_RETIRED));
    assertThat(snapshot.getMembershipsList())
        .containsExactly(
            ObjectGroupMembers.newBuilder()
                .setKey("alpha")
                .addMembers(ObjectGroupMember.newBuilder().setObjectId("object-1"))
                .addMembers(ObjectGroupMember.newBuilder().setObjectId("object-2"))
                .build());
  }

  @Test
  void aSourceWithoutGroupsGetsAnEmptySnapshotAtRevisionZero() throws Exception {
    UUID sourceId = UUID.randomUUID();

    var snapshot = subscribeAndAwaitSnapshot(sourceId);

    assertThat(snapshot.getRevision()).isZero();
    assertThat(snapshot.getLast()).isTrue();
    assertThat(snapshot.getGroupsList()).isEmpty();
    assertThat(snapshot.getMembershipsList()).isEmpty();
  }

  /** Layers share the event topic but have no Object Groups. */
  @Test
  void aLayerSubscriptionGetsAnEmptySnapshot() throws Exception {
    UUID layerId = UUID.randomUUID();
    var handler = new RecordingBinaryWebSocketHandler();
    WebSocketSession session = fixture.connect(websocketUrl(), handler);
    seedLayerAccess(layerId, awaitCurrentUserId());

    fixture.send(session, fixture.subscribe(layerId));

    var snapshot =
        ObjectGroupsSnapshot.parseFrom(awaitSnapshotFrame(handler, layerId).getPayload());
    assertThat(snapshot.getRevision()).isZero();
    assertThat(snapshot.getGroupsList()).isEmpty();
  }

  /** A client that ignores the header reads the snapshot as an empty batch of objects. */
  @Test
  void aSnapshotDecodedAsAnObjectBatchHoldsNoObjects() throws Exception {
    UUID sourceId = UUID.randomUUID();
    seedGroup(sourceId, "alpha", "Alpha", true, false);
    seedMembership(sourceId, "alpha", "object-1");
    var handler = new RecordingBinaryWebSocketHandler();
    WebSocketSession session = fixture.connect(websocketUrl(), handler);
    seedActiveSourceAccess(sourceId, awaitCurrentUserId());

    fixture.send(session, fixture.subscribe(sourceId));

    var frame = awaitSnapshotFrame(handler, sourceId);
    assertThat(MultiPayload.parseFrom(frame.getPayload()).getPayloadCount()).isZero();
  }

  /** Only a subscription that is let in gets a snapshot. */
  @Test
  void aRefusedSubscriptionGetsNoSnapshot() throws Exception {
    UUID refusedSourceId = UUID.randomUUID();
    UUID allowedSourceId = UUID.randomUUID();
    var handler = new RecordingBinaryWebSocketHandler();
    WebSocketSession session = fixture.connect(websocketUrl(), handler);
    seedActiveSourceAccess(allowedSourceId, awaitCurrentUserId());

    fixture.send(session, fixture.subscribe(refusedSourceId));
    var refusal = awaitMessage(handler, "subscription refusal");
    // The allowed subscription's snapshot shows snapshots are flowing on this socket.
    fixture.send(session, fixture.subscribe(allowedSourceId));
    awaitSnapshotFrame(handler, allowedSourceId);

    assertThat(refusal.getType()).isEqualTo(SocketMessage.Type.ERROR);
    assertNoFurtherFrame(handler);
  }

  /**
   * A source with tens of thousands of Memberships gets one compressed snapshot, under the
   * session's send buffer, holding every Membership.
   */
  @Test
  void aSnapshotOfManyMembershipsArrivesCompressedAndComplete() throws Exception {
    UUID sourceId = UUID.randomUUID();
    seedGroup(sourceId, "alpha", "Alpha", true, false);
    var members =
        IntStream.range(0, LARGE_MEMBERSHIP_COUNT)
            .mapToObj(_ -> UUID.randomUUID().toString())
            .toList();
    jdbcTemplate.batchUpdate(
        INSERT_MEMBERSHIP_SQL,
        members.stream().map(objectId -> new Object[] {sourceId, "alpha", objectId}).toList());
    var handler = new RecordingBinaryWebSocketHandler();
    WebSocketSession session = fixture.connect(websocketUrl(), handler);
    seedActiveSourceAccess(sourceId, awaitCurrentUserId());

    fixture.send(session, fixture.subscribe(sourceId));

    var frame = awaitSnapshotFrame(handler, sourceId);
    assertThat(frame.getCompressed()).isTrue();
    assertThat(frame.getSerializedSize()).isLessThan(SESSION_SEND_BUFFER_BYTES);
    byte[] payload;
    try (var input =
        new GZIPInputStream(new ByteArrayInputStream(frame.getPayload().toByteArray()))) {
      payload = input.readAllBytes();
    }
    var snapshot = ObjectGroupsSnapshot.parseFrom(payload);
    assertThat(snapshot.getMembershipsList())
        .singleElement()
        .satisfies(
            membership ->
                assertThat(membership.getMembersList())
                    .extracting(ObjectGroupMember::getObjectId)
                    .containsExactlyInAnyOrderElementsOf(members));
  }

  private ObjectGroupsSnapshot subscribeAndAwaitSnapshot(UUID sourceId) throws Exception {
    var handler = new RecordingBinaryWebSocketHandler();
    WebSocketSession session = fixture.connect(websocketUrl(), handler);
    seedActiveSourceAccess(sourceId, awaitCurrentUserId());
    fixture.send(session, fixture.subscribe(sourceId));
    return ObjectGroupsSnapshot.parseFrom(awaitSnapshotFrame(handler, sourceId).getPayload());
  }

  /**
   * Nothing else arrives within a quiet window. Snapshots of different sources run alongside each
   * other, so another source's snapshot can't serve as a barrier after which a stray one is ruled
   * out.
   */
  private static void assertNoFurtherFrame(RecordingBinaryWebSocketHandler handler)
      throws InterruptedException {
    assertThat(handler.pollMessage(QUIET_WINDOW_MILLIS, TimeUnit.MILLISECONDS)).isNull();
  }

  private SocketMessage awaitSnapshotFrame(RecordingBinaryWebSocketHandler handler, UUID topicId) {
    SocketMessage frame = awaitMessage(handler, "object group snapshot");
    assertObjectGroupSnapshotFrame(frame, topicId);
    return frame;
  }

  private UUID seedGroup(UUID sourceId, String key, String name, boolean locked, boolean deleted) {
    return jdbcTemplate.queryForObject(
        """
        INSERT INTO geo.object_group (source, group_key, name, locked, deleted_at)
        VALUES (?, ?, ?, ?, CASE WHEN ? THEN now() END)
        RETURNING id
        """,
        UUID.class,
        sourceId,
        key,
        name,
        locked,
        deleted);
  }

  private void recordGoneUpstream(UUID sourceId, String key) {
    jdbcTemplate.update(
        "INSERT INTO geo.object_group_observation (source, group_key, gone_upstream_at)"
            + " VALUES (?, ?, now())",
        sourceId,
        key);
  }

  private void seedMembership(UUID sourceId, String key, String objectId) {
    jdbcTemplate.update(INSERT_MEMBERSHIP_SQL, sourceId, key, objectId);
  }

  private void seedRevision(UUID sourceId, long revision) {
    jdbcTemplate.update(
        "INSERT INTO geo.object_group_revision (source, revision) VALUES (?, ?)",
        sourceId,
        revision);
  }

  private static ObjectGroupInfo group(
      UUID id, String key, String name, boolean locked, ObjectGroupState state) {
    return ObjectGroupInfo.newBuilder()
        .setId(id.toString())
        .setKey(key)
        .setName(name)
        .setLocked(locked)
        .setState(state)
        .build();
  }
}
