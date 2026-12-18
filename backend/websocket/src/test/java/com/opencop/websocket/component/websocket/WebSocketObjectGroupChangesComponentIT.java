// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.component.websocket;

import static com.opencop.websocket.component.support.assertion.EventTopicFrames.EVENT_TYPE;
import static com.opencop.websocket.component.support.assertion.EventTopicFrames.EVENT_VERSION;
import static com.opencop.websocket.component.support.assertion.EventTopicFrames.FIRST_VERSION;
import static com.opencop.websocket.component.support.assertion.EventTopicFrames.eventDestination;
import static com.opencop.websocket.component.support.assertion.ObjectGroupFrames.assertObjectGroupSnapshotFrame;
import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.model.cache.CacheChannel;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupOperation;
import com.opencop.websocket.component.support.AbstractWebSocketComponentIT;
import com.opencop.websocket.component.support.fixture.RecordingBinaryWebSocketHandler;
import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import java.util.stream.LongStream;
import java.util.zip.GZIPInputStream;
import opencop.core.proto.objectgroup.v1.ObjectGroupProtos.ObjectGroupMember;
import opencop.core.proto.objectgroup.v1.ObjectGroupProtos.ObjectGroupsChanges;
import opencop.core.proto.objectgroup.v1.ObjectGroupProtos.ObjectGroupsSnapshot;
import opencop.core.proto.websocket.SocketProtos.SocketMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.WebSocketSession;

/**
 * Announcements of a source's Object Group changes, published on their Redis channel as the
 * processor publishes them, reaching the sockets subscribed to the source's event topic.
 */
class WebSocketObjectGroupChangesComponentIT extends AbstractWebSocketComponentIT {

  private static final String OBJECT_GROUPS_CHANGES = "object-groups.changes";
  private static final String ALPHA = "group-alpha";
  private static final long QUIET_WINDOW_MILLIS = 300;
  // Enough UUID object ids for a members operation to encode to over the compression threshold.
  private static final int LARGE_MEMBER_COUNT = 3_000;
  // Announcements published back to back: enough that a listener container dispatching each
  // message on its own thread would deliver some out of order.
  private static final int BURST_SIZE = 300;

  @BeforeEach
  void clearObjectGroups() {
    jdbcTemplate.update("DELETE FROM geo.object_group_membership");
    jdbcTemplate.update("DELETE FROM geo.object_group_observation");
    jdbcTemplate.update("DELETE FROM geo.object_group");
    jdbcTemplate.update("DELETE FROM geo.object_group_revision");
  }

  @Test
  void theNextAnnouncementReachesEverySubscribedSocketAsOneChangesFrame() throws Exception {
    UUID sourceId = fixture.sameCharUuid('c');
    seedRevision(sourceId, 5);
    var firstTab = subscribeAndAwaitSnapshot(sourceId, 5);
    var secondTab = subscribeAndAwaitSnapshot(sourceId, 5);

    announce(sourceId, 6, new ObjectGroupOperation.Joined("object-1", ALPHA));

    for (var tab : List.of(firstTab, secondTab)) {
      var changes = awaitChanges(tab, sourceId);
      assertThat(changes.getRevision()).isEqualTo(6);
      assertThat(changes.getOperationsList())
          .singleElement()
          .satisfies(
              operation -> {
                assertThat(operation.getJoined().getObjectId()).isEqualTo("object-1");
                assertThat(operation.getJoined().getKey()).isEqualTo(ALPHA);
              });
    }
  }

  /** A source's announcements deliver in order, so a socket applies each on top of the last. */
  @Test
  void everyAnnouncementReachesTheSocketInRevisionOrder() throws Exception {
    UUID sourceId = fixture.sameCharUuid('d');
    var tab = subscribeAndAwaitSnapshot(sourceId, 0);

    for (long revision = 1; revision <= 3; revision++) {
      announce(sourceId, revision, new ObjectGroupOperation.Emptied(ALPHA));
    }

    assertThat(awaitChanges(tab, sourceId).getRevision()).isEqualTo(1);
    assertThat(awaitChanges(tab, sourceId).getRevision()).isEqualTo(2);
    assertThat(awaitChanges(tab, sourceId).getRevision()).isEqualTo(3);
  }

  @Test
  void anAnnouncementOfASourceNoSocketFollowsSendsNothingAndStopsNothing() throws Exception {
    UUID followed = fixture.sameCharUuid('e');
    var tab = subscribeAndAwaitSnapshot(followed, 0);

    announce(UUID.randomUUID(), 1, new ObjectGroupOperation.Emptied(ALPHA));
    announce(followed, 1, new ObjectGroupOperation.Emptied(ALPHA));

    assertThat(awaitChanges(tab, followed).getRevision()).isEqualTo(1);
    assertNoFurtherFrame(tab);
  }

  @Test
  void aSocketThatUnsubscribedReceivesNoChanges() throws Exception {
    UUID sourceId = fixture.sameCharUuid('f');
    var staying = subscribeAndAwaitSnapshot(sourceId, 0);
    var leaving = subscribeAndAwaitSnapshot(sourceId, 0);

    fixture.send(leaving.session(), fixture.unsubscribe(sourceId));
    await(
        () -> sessionRegistry.getDestinationSessions(eventDestination(sourceId)).size() == 1,
        fixture.defaultTimeout(),
        "the unsubscribe processed");
    announce(sourceId, 1, new ObjectGroupOperation.Emptied(ALPHA));

    assertThat(awaitChanges(staying, sourceId).getRevision()).isEqualTo(1);
    assertNoFurtherFrame(leaving);
  }

  /**
   * A change no socket sees still reaches every socket as a frame with no operations, so the
   * revisions a socket receives follow each other and a gap tells of a lost one.
   */
  @Test
  void aChangeNoSocketSeesArrivesAsAFrameWithNoOperations() throws Exception {
    UUID sourceId = fixture.sameCharUuid('a');
    var firstTab = subscribeAndAwaitSnapshot(sourceId, 0);
    var secondTab = subscribeAndAwaitSnapshot(sourceId, 0);

    announce(sourceId, 1);
    announce(sourceId, 2, new ObjectGroupOperation.Emptied(ALPHA));

    for (var tab : List.of(firstTab, secondTab)) {
      var silent = awaitChanges(tab, sourceId);
      assertThat(silent.getRevision()).isEqualTo(1);
      assertThat(silent.getOperationsList()).isEmpty();
      assertThat(awaitChanges(tab, sourceId).getRevision()).isEqualTo(2);
    }
  }

  private Tab subscribeAndAwaitSnapshot(UUID sourceId, long revision) throws Exception {
    var handler = new RecordingBinaryWebSocketHandler();
    WebSocketSession session = fixture.connect(websocketUrl(), handler);
    fixture.send(session, fixture.subscribe(sourceId));
    var frame = awaitMessage(handler, "object group snapshot");
    assertObjectGroupSnapshotFrame(frame, sourceId);
    assertThat(ObjectGroupsSnapshot.parseFrom(frame.getPayload()).getRevision())
        .isEqualTo(revision);
    return new Tab(session, handler);
  }

  /**
   * A burst of announcements still delivers in order: the Redis listener container calls the
   * listener on the subscription's own thread, one message at a time, as they arrive.
   */
  @Test
  void aBurstOfAnnouncementsReachesTheSocketInRevisionOrder() throws Exception {
    UUID sourceId = fixture.sameCharUuid('9');
    var tab = subscribeAndAwaitSnapshot(sourceId, 0);

    for (long revision = 1; revision <= BURST_SIZE; revision++) {
      announce(sourceId, revision);
    }

    var received = new ArrayList<Long>();
    for (var index = 0; index < BURST_SIZE; index++) {
      received.add(awaitChanges(tab, sourceId).getRevision());
    }
    assertThat(received).isEqualTo(LongStream.rangeClosed(1, BURST_SIZE).boxed().toList());
  }

  /**
   * An integration creating a group with thousands of recorded Memberships announces them in one
   * members operation, which arrives compressed, as a large snapshot does, and complete.
   */
  @Test
  void aLargeChangesFrameArrivesCompressedAndComplete() throws Exception {
    UUID sourceId = fixture.sameCharUuid('b');
    seedRevision(sourceId, 2);
    var tab = subscribeAndAwaitSnapshot(sourceId, 2);
    var members =
        IntStream.range(0, LARGE_MEMBER_COUNT).mapToObj(_ -> UUID.randomUUID().toString()).toList();

    announce(sourceId, 3, new ObjectGroupOperation.Members(ALPHA, members));

    var frame = awaitMessage(tab.handler(), "object group changes");
    assertObjectGroupChangesFrame(frame, sourceId);
    assertThat(frame.getCompressed()).isTrue();
    byte[] payload;
    try (var input =
        new GZIPInputStream(new ByteArrayInputStream(frame.getPayload().toByteArray()))) {
      payload = input.readAllBytes();
    }
    var changes = ObjectGroupsChanges.parseFrom(payload);
    assertThat(changes.getRevision()).isEqualTo(3);
    assertThat(changes.getOperationsList())
        .singleElement()
        .satisfies(
            operation -> {
              assertThat(operation.getMembers().getKey()).isEqualTo(ALPHA);
              assertThat(operation.getMembers().getMembersList())
                  .extracting(ObjectGroupMember::getObjectId)
                  .containsExactlyElementsOf(members);
            });
  }

  private ObjectGroupsChanges awaitChanges(Tab tab, UUID sourceId) throws Exception {
    var frame = awaitMessage(tab.handler(), "object group changes");
    assertObjectGroupChangesFrame(frame, sourceId);
    return ObjectGroupsChanges.parseFrom(frame.getPayload());
  }

  private void announce(UUID sourceId, long revision, ObjectGroupOperation... operations) {
    stringRedisTemplate.convertAndSend(
        CacheChannel.OBJECT_GROUP_CHANGES.name(),
        objectMapper.writeValueAsString(
            new ObjectGroupAnnouncement(sourceId, revision, List.of(operations))));
  }

  private void seedRevision(UUID sourceId, long revision) {
    jdbcTemplate.update(
        """
        INSERT INTO geo.object_group_revision (source, revision) VALUES (?, ?)
        ON CONFLICT (source) DO UPDATE SET revision = EXCLUDED.revision
        """,
        sourceId,
        revision);
  }

  private static void assertObjectGroupChangesFrame(SocketMessage frame, UUID sourceId) {
    assertThat(frame.getType()).isEqualTo(SocketMessage.Type.SEND);
    assertThat(frame.getDestination()).isEqualTo(eventDestination(sourceId));
    assertThat(frame.getHeadersMap())
        .containsEntry(EVENT_TYPE, OBJECT_GROUPS_CHANGES)
        .containsEntry(EVENT_VERSION, FIRST_VERSION);
  }

  private static void assertNoFurtherFrame(Tab tab) throws InterruptedException {
    assertThat(tab.handler().pollMessage(QUIET_WINDOW_MILLIS, TimeUnit.MILLISECONDS)).isNull();
  }

  private record Tab(WebSocketSession session, RecordingBinaryWebSocketHandler handler) {}
}
