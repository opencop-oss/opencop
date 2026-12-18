// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.objectgroup;

import com.opencop.core.api.general.business.model.Caller;
import com.opencop.core.api.general.business.model.audit.AuditChange;
import com.opencop.core.api.general.business.model.audit.AuditEntry.EntityType;
import com.opencop.core.api.general.business.model.audit.AuditEntry.Operation;
import com.opencop.core.api.general.business.model.audit.AuditEvent;
import com.opencop.core.api.general.business.policy.connection.ConfinedWritePolicy;
import com.opencop.core.api.general.business.policy.objectgroup.ObjectGroupPolicy;
import com.opencop.core.api.general.business.usecase.connection.DataSourceAuditProjection;
import com.opencop.core.api.general.ports.gateway.audit.AuditRecorder;
import com.opencop.core.api.general.ports.gateway.connection.ConnectionMetadataGateway;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupGateway;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupRecordPublisher;
import com.opencop.core.api.general.ports.usecase.connection.ConnectionExceptionCodes;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.connection.WriteScope;
import com.opencop.core.sdk.business.usecase.integration.connection.ConfinedWrites;
import com.opencop.core.sdk.model.objectgroup.ObjectGroup;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupState;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionException;
import com.opencop.core.sdk.ports.integration.connection.extension.ExtensionFailure;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionObjectGroups;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * One connection's Object Groups, changed as one user through the connection's integration.
 *
 * <p>Writes are {@link ConfinedWrites confined}, one at a time in the connection's Object Groups
 * write scope: the limit is exact, each change's record is queued in the order the changes commit,
 * and no group is created for an integration the connection left. Each change is recorded in the
 * data source's audit history as that user, in the change's own transaction and before its record
 * is queued for the processor, so a failure to queue takes the entry back with the change; a write
 * that changes nothing records nothing.
 */
public final class ConnectionObjectGroupsUsecase implements WritableConnectionObjectGroups {

  private static final Logger log = LoggerFactory.getLogger(ConnectionObjectGroupsUsecase.class);

  private static final String OPERATION = "change Object Groups";

  private final UUID sourceId;
  private final IntegrationConnectionSchemaReference integration;
  private final Caller actor;
  private final ObjectGroupGateway groups;
  private final ConfinedWrites confined;
  private final ConnectionMetadataGateway connections;
  private final int maxGroups;
  private final ObjectGroupRecordPublisher groupRecords;
  private final AuditRecorder auditRecorder;
  private final DataSourceAuditProjection projection;

  /**
   * @param actor the user whose extension operation changes the groups
   */
  public ConnectionObjectGroupsUsecase(
      UUID sourceId,
      IntegrationConnectionSchemaReference integration,
      Caller actor,
      ObjectGroupGateway groups,
      GuardedConnectionWrites writes,
      ConnectionMetadataGateway connections,
      int maxGroups,
      ObjectGroupRecordPublisher groupRecords,
      AuditRecorder auditRecorder,
      DataSourceAuditProjection projection) {
    this.sourceId = sourceId;
    this.integration = integration;
    this.actor = actor;
    this.groups = groups;
    this.confined =
        new ConfinedWrites(
            writes,
            sourceId,
            integration.integrationId(),
            WriteScope.OBJECT_GROUPS,
            reason -> ConfinedWritePolicy.refusal(reason, integration, OPERATION));
    this.connections = connections;
    this.maxGroups = maxGroups;
    this.groupRecords = groupRecords;
    this.auditRecorder = auditRecorder;
    this.projection = projection;
  }

  @Override
  public ObjectGroup createLockedGroup(String key, String name)
      throws ConnectionExtensionException {
    return create(key, name, true);
  }

  @Override
  public ObjectGroup createUnlockedGroup(String key, String name)
      throws ConnectionExtensionException {
    return create(key, name, false);
  }

  /**
   * The new name is queued for the processor under the connection's lock, before the rename
   * commits, so the source's browsers learn it in order with the source's messages. Should queueing
   * fail, nothing is renamed and the integration is told. A rename to the name the group has
   * changes nothing and queues nothing.
   */
  @Override
  public ObjectGroup renameGroup(String key, String name) throws ConnectionExtensionException {
    ObjectGroupPolicy.requireKey(key);
    ObjectGroupPolicy.requireName(name);
    var written =
        confined.holding(
            () -> {
              var existing =
                  groups.find(sourceId, key).orElseThrow(ConnectionObjectGroupsUsecase::notFound);
              if (existing.name().equals(name)) {
                return Written.unchanged(existing);
              }
              var renamed = groups.rename(sourceId, key, name, actor.userId());
              audit(projection.objectGroupRenamed(existing, renamed));
              // Queued before the rename commits: a failure undoes it, so Core never holds a name
              // the browsers were not told of.
              groupRecords.publishRenamed(sourceId, key);
              return Written.changed(renamed);
            });
    if (written.changed()) {
      log.info(
          "Object Group {} of connection {} renamed by user {}", key, sourceId, actor.userId());
    }
    return written.group();
  }

  /**
   * The group goes from Core at once, kept only as a record of who deleted it and when; its
   * memberships end in the processor, which the deletion is queued for under the connection's lock,
   * before the deletion commits. Should queueing fail, nothing is deleted and the integration is
   * told, so Core never drops a group whose memberships remain. Should the deletion fail to commit
   * after queueing, or the broker take the record after Core stopped waiting for it, the group
   * stays, without members until upstream joins come again, until the integration repeats the
   * delete: a missing group is queued again too.
   */
  @Override
  public void deleteGroup(String key) throws ConnectionExtensionException {
    ObjectGroupPolicy.requireKey(key);
    boolean deleted =
        confined.holding(
            () -> {
              var existing = groups.find(sourceId, key);
              if (existing.isPresent()) {
                groups.delete(sourceId, key, actor.userId());
              }
              existing.ifPresent(group -> audit(projection.objectGroupDeleted(group)));
              // Queued before the deletion commits: a failure undoes it, so Core never drops a
              // group whose memberships the processor keeps. Queued for a missing group too, so a
              // repeated delete ends memberships an earlier attempt may have left.
              groupRecords.publishDeleted(sourceId, key, existing.isPresent());
              return existing.isPresent();
            });
    if (deleted) {
      log.info(
          "Object Group {} of connection {} deleted by user {}", key, sourceId, actor.userId());
    }
  }

  @Override
  public List<ObjectGroup> listGroups() {
    return groups.list(sourceId);
  }

  @Override
  public int limit() {
    return maxGroups;
  }

  /**
   * The processor alone records which groups are gone upstream, in order with the source's
   * messages, and may not yet have applied a retirement the upstream sent before this create. Every
   * create therefore queues the group's reactivation for the processor under the connection's lock
   * and before the write commits, as a deletion is, whether Core shows the group retired, active or
   * not at all: the integration creating it says it is there upstream now, so no earlier retirement
   * may leave it retired. Should queueing fail, nothing is written and the integration is told; a
   * record the broker takes after Core stopped waiting still makes the processor forget the group
   * was gone upstream, and the integration's repeat brings Core in line. A create repeated before
   * the processor applies the reactivation still finds the group retired, so it reactivates it, and
   * is audited, again.
   */
  private ObjectGroup create(String key, String name, boolean locked)
      throws ConnectionExtensionException {
    ObjectGroupPolicy.requireKey(key);
    ObjectGroupPolicy.requireName(name);
    var written =
        confined.holding(
            () -> {
              var existing = groups.find(sourceId, key);
              var creation = ObjectGroupPolicy.creation(existing, locked);
              var write =
                  switch (creation) {
                    case REPEAT -> Written.unchanged(existing.orElseThrow());
                    case REACTIVATE ->
                        Written.reactivated(
                            active(groups.reactivate(sourceId, key, actor.userId())));
                    case CREATE -> Written.changed(active(createNew(key, name, locked)));
                  };
              if (write.reactivated()) {
                audit(projection.objectGroupReactivated(write.group()));
              } else if (write.changed()) {
                audit(projection.objectGroupCreated(write.group()));
              }
              groupRecords.publishReactivated(sourceId, key, creation);
              return write;
            });
    if (written.changed()) {
      log.info(
          "Object Group {} of connection {} {} {} by user {}",
          key,
          sourceId,
          written.reactivated() ? "reactivated" : "created",
          locked ? "locked" : "unlocked",
          actor.userId());
    }
    return written.group();
  }

  private ObjectGroup createNew(String key, String name, boolean locked)
      throws ConnectionExtensionException {
    try {
      ObjectGroupPolicy.assertRoomForAnother(groups.count(sourceId), maxGroups);
    } catch (ConnectionExtensionException full) {
      // The integration may catch the refusal, so its reported failure alone could go unseen.
      log.info(
          "Object Group {} of connection {} not created: the connection keeps its limit of {}",
          key,
          sourceId,
          maxGroups);
      throw full;
    }
    return groups.create(sourceId, key, name, locked, actor.userId());
  }

  /** Records a change of the data source, named as it reads while the write holds it. */
  private void audit(AuditChange change) {
    auditRecorder.record(
        new AuditEvent(
            EntityType.DATA_SOURCE,
            sourceId,
            connections.findById(sourceId).name(),
            Operation.OBJECT_GROUPS_CHANGED,
            actor,
            change,
            AuditEvent.CURRENT_CHANGE_VERSION));
  }

  /**
   * The group as the integration made it: active. Core lists a reactivated group, or one created
   * under a key a deleted group left recorded gone, as retired until the processor applies the
   * queued reactivation.
   */
  private static ObjectGroup active(ObjectGroup group) {
    return new ObjectGroup(
        group.id(), group.key(), group.name(), ObjectGroupState.ACTIVE, group.locked());
  }

  /**
   * A group as a write left it, whether the write changed it, and whether it brought the group
   * back: what decides its audit entry, and its log line once committed.
   */
  private record Written(ObjectGroup group, boolean changed, boolean reactivated) {

    static Written changed(ObjectGroup group) {
      return new Written(group, true, false);
    }

    static Written reactivated(ObjectGroup group) {
      return new Written(group, true, true);
    }

    static Written unchanged(ObjectGroup group) {
      return new Written(group, false, false);
    }
  }

  private static ConnectionExtensionException notFound() {
    var code = ConnectionExceptionCodes.OBJECT_GROUP_NOT_FOUND;
    return new ConnectionExtensionException(
        ExtensionFailure.NOT_FOUND, code.code(), code.description());
  }
}
