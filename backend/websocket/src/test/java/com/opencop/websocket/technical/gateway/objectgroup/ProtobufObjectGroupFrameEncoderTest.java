// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.gateway.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupOperation;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.websocket.business.model.objectgroup.ObjectGroupMembers;
import com.opencop.websocket.business.model.objectgroup.ObjectGroupSnapshot;
import java.util.List;
import java.util.UUID;
import opencop.core.proto.objectgroup.v1.ObjectGroupProtos;
import opencop.core.proto.websocket.SocketProtos.SocketMessage.MultiPayload;
import org.junit.jupiter.api.Test;

class ProtobufObjectGroupFrameEncoderTest {

  private static final UUID ALPHA_ID = UUID.fromString("00000000-0000-4000-8000-000000000b01");
  private static final UUID BRAVO_ID = UUID.fromString("00000000-0000-4000-8000-000000000b02");

  private final ProtobufObjectGroupFrameEncoder encoder = new ProtobufObjectGroupFrameEncoder();

  @Test
  void encodesTheSnapshotAsItsOnlyPartWithEveryGroupAndMembership() throws Exception {
    var snapshot =
        new ObjectGroupSnapshot(
            12,
            List.of(
                new ObjectGroup(ALPHA_ID, "alpha", "Alpha", ObjectGroupState.ACTIVE, true),
                new ObjectGroup(BRAVO_ID, "bravo", "Bravo", ObjectGroupState.RETIRED, false)),
            List.of(new ObjectGroupMembers("alpha", List.of("object-1", "object-2"))));

    var decoded = ObjectGroupProtos.ObjectGroupsSnapshot.parseFrom(encoder.snapshot(snapshot));

    assertThat(decoded.getRevision()).isEqualTo(12);
    assertThat(decoded.getPart()).isZero();
    assertThat(decoded.getLast()).isTrue();
    assertThat(decoded.getGroupsList())
        .extracting(
            ObjectGroupProtos.ObjectGroupInfo::getId,
            ObjectGroupProtos.ObjectGroupInfo::getKey,
            ObjectGroupProtos.ObjectGroupInfo::getName,
            ObjectGroupProtos.ObjectGroupInfo::getLocked,
            ObjectGroupProtos.ObjectGroupInfo::getState)
        .containsExactly(
            tuple(
                ALPHA_ID.toString(),
                "alpha",
                "Alpha",
                true,
                ObjectGroupProtos.ObjectGroupState.OBJECT_GROUP_STATE_ACTIVE),
            tuple(
                BRAVO_ID.toString(),
                "bravo",
                "Bravo",
                false,
                ObjectGroupProtos.ObjectGroupState.OBJECT_GROUP_STATE_RETIRED));
    assertThat(decoded.getMemberships(0).getKey()).isEqualTo("alpha");
    assertThat(decoded.getMemberships(0).getMembersList())
        .extracting(ObjectGroupProtos.ObjectGroupMember::getObjectId)
        .containsExactly("object-1", "object-2");
  }

  /** A client that ignores the frame's type reads it as an object batch with no objects. */
  @Test
  void aSnapshotReadsAsAnEmptyObjectBatch() throws Exception {
    var snapshot =
        new ObjectGroupSnapshot(
            3,
            List.of(new ObjectGroup(ALPHA_ID, "alpha", "Alpha", ObjectGroupState.ACTIVE, true)),
            List.of(new ObjectGroupMembers("alpha", List.of("object-1"))));

    assertThat(MultiPayload.parseFrom(encoder.snapshot(snapshot)).getPayloadCount()).isZero();
  }

  @Test
  void encodesTheChangesWithTheirRevisionAndEveryOperationInOrder() throws Exception {
    var announcement =
        new ObjectGroupAnnouncement(
            UUID.randomUUID(),
            8,
            List.of(
                new ObjectGroupOperation.Joined("object-1", "alpha"),
                new ObjectGroupOperation.Left("object-2", "alpha"),
                new ObjectGroupOperation.Emptied("alpha"),
                new ObjectGroupOperation.Group(
                    new ObjectGroup(ALPHA_ID, "alpha", "Alpha", ObjectGroupState.RETIRED, true)),
                new ObjectGroupOperation.Members("alpha", List.of("object-1", "object-2")),
                new ObjectGroupOperation.GroupRemoved("alpha")));

    var decoded = ObjectGroupProtos.ObjectGroupsChanges.parseFrom(encoder.changes(announcement));

    assertThat(decoded.getRevision()).isEqualTo(8);
    assertThat(decoded.getOperationsList())
        .containsExactly(
            ObjectGroupProtos.ObjectGroupOperation.newBuilder()
                .setJoined(membership("object-1", "alpha"))
                .build(),
            ObjectGroupProtos.ObjectGroupOperation.newBuilder()
                .setLeft(membership("object-2", "alpha"))
                .build(),
            ObjectGroupProtos.ObjectGroupOperation.newBuilder().setEmptied("alpha").build(),
            ObjectGroupProtos.ObjectGroupOperation.newBuilder()
                .setGroup(
                    ObjectGroupProtos.ObjectGroupInfo.newBuilder()
                        .setId(ALPHA_ID.toString())
                        .setKey("alpha")
                        .setName("Alpha")
                        .setLocked(true)
                        .setState(ObjectGroupProtos.ObjectGroupState.OBJECT_GROUP_STATE_RETIRED))
                .build(),
            ObjectGroupProtos.ObjectGroupOperation.newBuilder()
                .setMembers(
                    ObjectGroupProtos.ObjectGroupMembers.newBuilder()
                        .setKey("alpha")
                        .addMembers(member("object-1"))
                        .addMembers(member("object-2")))
                .build(),
            ObjectGroupProtos.ObjectGroupOperation.newBuilder().setGroupRemoved("alpha").build());
  }

  /** A client that ignores the frame's type reads it as an object batch with no objects. */
  @Test
  void changesReadAsAnEmptyObjectBatch() throws Exception {
    var announcement =
        new ObjectGroupAnnouncement(
            UUID.randomUUID(), 2, List.of(new ObjectGroupOperation.Joined("object-1", "alpha")));

    assertThat(MultiPayload.parseFrom(encoder.changes(announcement)).getPayloadCount()).isZero();
  }

  private static ObjectGroupProtos.ObjectGroupMember member(String objectId) {
    return ObjectGroupProtos.ObjectGroupMember.newBuilder().setObjectId(objectId).build();
  }

  private static ObjectGroupProtos.ObjectGroupMembership membership(
      String objectId, String groupKey) {
    return ObjectGroupProtos.ObjectGroupMembership.newBuilder()
        .setObjectId(objectId)
        .setKey(groupKey)
        .build();
  }
}
