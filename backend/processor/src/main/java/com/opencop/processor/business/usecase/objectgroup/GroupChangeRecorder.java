// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.objectgroup;

import static java.util.function.Predicate.not;
import static java.util.stream.Collectors.joining;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.core.sdk.ports.gateway.cache.CachePublisher;
import com.opencop.processor.business.factory.objectgroup.MembershipStepsFactory;
import com.opencop.processor.business.factory.objectgroup.ObjectGroupAnnouncementFactory;
import com.opencop.processor.business.model.objectgroup.GroupWideChange;
import com.opencop.processor.business.model.objectgroup.ObjectGroupMessage;
import com.opencop.processor.business.model.objectgroup.RecordedGroupChanges;
import com.opencop.processor.business.policy.objectgroup.GroupChangeAdmissionPolicy;
import com.opencop.processor.ports.gateway.objectgroup.ObjectGroupMembershipStore;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Records a raw batch's Group Changes and the host's group records as memberships, in the order
 * they came, and announces each change a browser sees, with the operations it applies, once its
 * caller has committed the batch.
 *
 * <p>Memberships are a relation of their own: objects carry no groups, so recording them changes no
 * object, and ending a group leaves its objects as they are. A batch records all its changes in one
 * transaction, so a retried batch records the same memberships again, but for the one case {@link
 * ObjectGroupMembershipStore#recordSteps} describes.
 *
 * <p>A message is recorded only as {@link GroupChangeAdmissionPolicy} admits it, given its source
 * as held for the batch: records still in flight for a source archived, or moved to another
 * integration than the one that reported them, are dropped, since archiving or the move ended its
 * memberships.
 */
public class GroupChangeRecorder {

  private static final Logger log = LoggerFactory.getLogger(GroupChangeRecorder.class);
  private static final String MEMBERSHIPS_ENDED = "ended its memberships";
  private static final String MEMBERSHIPS_TRIMMED =
      "ended the memberships its member list leaves out";
  private static final String GONE_FORGOTTEN = "forgot it was gone upstream";
  private static final String GONE_RECORDED = "recorded it gone upstream";
  private static final String ROW_DELETED = "deleted";
  private static final String ROW_CREATED = "created";
  private static final String ROW_RENAMED = "renamed";

  private final ObjectGroupMembershipStore store;
  private final CachePublisher<ObjectGroupAnnouncement> announcements;

  public GroupChangeRecorder(
      ObjectGroupMembershipStore store, CachePublisher<ObjectGroupAnnouncement> announcements) {
    this.store = store;
    this.announcements = announcements;
  }

  /**
   * Records the batch, counting a revision for each source it changed, and returns each changed
   * source's announcement, with the operations a browser applies, and the memberships ended in the
   * groups whose first ending was a member list asking to hide what it leaves orphaned. The store
   * joins a transaction the caller runs, so the caller {@link #announce announces} them, and hides
   * what is orphaned, once that transaction commits: an announcement sent before, of a batch then
   * rolled back, would tell browsers of a revision the retried batch counts again.
   */
  public RecordedGroupChanges recordBatch(List<ObjectGroupMessage> batch) {
    // A batch with nothing to record holds no source and opens no transaction.
    if (MembershipStepsFactory.steps(batch).isEmpty()) {
      return RecordedGroupChanges.NONE;
    }
    var sources = new LinkedHashSet<UUID>();
    batch.forEach(message -> sources.add(message.source()));
    var recorded =
        store.recordSteps(sources, held -> MembershipStepsFactory.steps(admitted(batch, held)));
    recorded.groupWideChanges().forEach(GroupChangeRecorder::logGroupWideChange);
    return new RecordedGroupChanges(
        ObjectGroupAnnouncementFactory.announcements(recorded), recorded.leftOutToHide());
  }

  /** The batch's messages that may be recorded, given their sources as held, in order. */
  private static List<ObjectGroupMessage> admitted(
      List<ObjectGroupMessage> batch, Map<UUID, Optional<HeldConnection>> held) {
    var admitted = new ArrayList<ObjectGroupMessage>(batch.size());
    for (var message : batch) {
      if (GroupChangeAdmissionPolicy.access(message, held.get(message.source()))
          instanceof ConnectionWriteAccess.Refused(var reason)) {
        log.debug(
            "Object Group message of source {} not recorded: refused as {}",
            message.source(),
            reason);
      } else {
        admitted.add(message);
      }
    }
    return admitted;
  }

  /**
   * Announces each changed source's revision in turn, once the batch that changed them committed.
   * The changes are committed whether or not their announcement goes out: a source's next
   * announcement shows browsers one was missed, and they re-subscribe for a fresh snapshot.
   *
   * <p>A failed publish ends the batch's announcing. Redis is then most likely unreachable, and
   * each further attempt would hold the batch, and the objects it maps, for the whole Redis
   * timeout.
   */
  public void announce(List<ObjectGroupAnnouncement> batchAnnouncements) {
    for (int index = 0; index < batchAnnouncements.size(); index++) {
      var announcement = batchAnnouncements.get(index);
      try {
        announcements.publish(announcement);
      } catch (RuntimeException e) {
        log.warn(
            "Object Group changes of {} source(s) were not announced, starting with source {} at"
                + " revision {}",
            batchAnnouncements.size() - index,
            announcement.sourceId(),
            announcement.revision(),
            e);
        return;
      }
    }
  }

  /**
   * One line per group changed as a whole, since that changes many memberships at once, saying what
   * took effect: what happened to the group's own row, then what the store changed, in order. A
   * change that found nothing to do, such as a repeated create of a group never recorded gone, logs
   * at debug.
   */
  private static void logGroupWideChange(GroupWideChange change) {
    var effects = describe(change);
    if (effects.isEmpty()) {
      log.debug(
          "Object Group {} of source {}: nothing to change", change.groupKey(), change.source());
    } else {
      log.info("Object Group {} of source {}: {}", change.groupKey(), change.source(), effects);
    }
  }

  private static String describe(GroupWideChange change) {
    // A step keeps whether the group was deleted and whether one was created, not in which order.
    var toRow = new ArrayList<String>();
    if (change.row().deleted()) {
      toRow.add(ROW_DELETED);
    }
    if (change.row().created()) {
      toRow.add(ROW_CREATED);
    }
    if (change.row().renamed()) {
      toRow.add(ROW_RENAMED);
    }
    var stored = new ArrayList<String>();
    if (change.endsMemberships()) {
      stored.add(change.endsEveryMembership() ? MEMBERSHIPS_ENDED : MEMBERSHIPS_TRIMMED);
    }
    if (change.clearsGone()) {
      stored.add(GONE_FORGOTTEN);
    }
    if (change.recordsGone()) {
      stored.add(GONE_RECORDED);
    }
    return Stream.of(String.join(", ", toRow), String.join(", then ", stored))
        .filter(not(String::isEmpty))
        .collect(joining("; "));
  }
}
