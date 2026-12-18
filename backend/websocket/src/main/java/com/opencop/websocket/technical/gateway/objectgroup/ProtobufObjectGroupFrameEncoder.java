// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.websocket.technical.gateway.objectgroup;

import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupOperation;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.websocket.business.model.objectgroup.ObjectGroupSnapshot;
import com.opencop.websocket.ports.gateway.objectgroup.ObjectGroupFrameEncoder;
import java.util.List;
import opencop.core.proto.objectgroup.v1.ObjectGroupProtos;

/**
 * Encodes Object Group frames as their protobuf messages. The wire types are named through {@link
 * ObjectGroupProtos}, since several share their names with the domain's.
 */
public class ProtobufObjectGroupFrameEncoder implements ObjectGroupFrameEncoder {

  private static final int FIRST_PART = 0;

  @Override
  public byte[] snapshot(ObjectGroupSnapshot snapshot) {
    var message =
        ObjectGroupProtos.ObjectGroupsSnapshot.newBuilder()
            .setRevision(snapshot.revision())
            .setPart(FIRST_PART)
            .setLast(true);
    snapshot.groups().forEach(group -> message.addGroups(info(group)));
    snapshot
        .memberships()
        .forEach(
            members -> message.addMemberships(members(members.groupKey(), members.objectIds())));
    return message.build().toByteArray();
  }

  @Override
  public byte[] changes(ObjectGroupAnnouncement announcement) {
    var message =
        ObjectGroupProtos.ObjectGroupsChanges.newBuilder().setRevision(announcement.revision());
    announcement.operations().forEach(operation -> message.addOperations(operation(operation)));
    return message.build().toByteArray();
  }

  private static ObjectGroupProtos.ObjectGroupOperation operation(ObjectGroupOperation operation) {
    var message = ObjectGroupProtos.ObjectGroupOperation.newBuilder();
    switch (operation) {
      case ObjectGroupOperation.Group(var group) -> message.setGroup(info(group));
      case ObjectGroupOperation.GroupRemoved(var groupKey) -> message.setGroupRemoved(groupKey);
      case ObjectGroupOperation.Members(var groupKey, var objectIds) ->
          message.setMembers(members(groupKey, objectIds));
      case ObjectGroupOperation.Emptied(var groupKey) -> message.setEmptied(groupKey);
      case ObjectGroupOperation.Joined(var objectId, var groupKey) ->
          message.setJoined(membership(objectId, groupKey));
      case ObjectGroupOperation.Left(var objectId, var groupKey) ->
          message.setLeft(membership(objectId, groupKey));
    }
    return message.build();
  }

  private static ObjectGroupProtos.ObjectGroupMembership membership(
      String objectId, String groupKey) {
    return ObjectGroupProtos.ObjectGroupMembership.newBuilder()
        .setObjectId(objectId)
        .setKey(groupKey)
        .build();
  }

  private static ObjectGroupProtos.ObjectGroupInfo info(ObjectGroup group) {
    return ObjectGroupProtos.ObjectGroupInfo.newBuilder()
        .setId(group.id().toString())
        .setKey(group.key())
        .setName(group.name())
        .setLocked(group.locked())
        .setState(state(group.state()))
        .build();
  }

  private static ObjectGroupProtos.ObjectGroupMembers members(
      String groupKey, List<String> objectIds) {
    var members = ObjectGroupProtos.ObjectGroupMembers.newBuilder().setKey(groupKey);
    objectIds.forEach(objectId -> members.addMembersBuilder().setObjectId(objectId));
    return members.build();
  }

  private static ObjectGroupProtos.ObjectGroupState state(ObjectGroupState state) {
    return switch (state) {
      case ACTIVE -> ObjectGroupProtos.ObjectGroupState.OBJECT_GROUP_STATE_ACTIVE;
      case RETIRED -> ObjectGroupProtos.ObjectGroupState.OBJECT_GROUP_STATE_RETIRED;
    };
  }
}
