// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.gateway.objectgroup;

import com.opencop.core.api.general.business.model.objectgroup.ObjectGroupCreation;
import java.util.UUID;

/**
 * Tells the data plane what Core did to one of a source's Object Groups, in order with the source's
 * own messages, since the data plane alone records the groups' memberships and which of them are
 * gone upstream.
 *
 * <p>Each call returns once the data plane's queue holds the record, and is made under the
 * connection's lock before the change commits, so a failure to queue undoes the change. That leaves
 * three windows, each healed by repeating the call that opened it: the connection's lock is held
 * while the broker is slow to answer, a change can fail to commit after its record is queued, and a
 * call that failed because the broker answered too late may still have queued its record.
 */
public interface ObjectGroupRecordPublisher {

  /**
   * The group is deleted: the data plane ends its memberships and forgets it was gone upstream.
   *
   * @param found whether the delete found the group, so the data plane tells browsers it is gone
   * @throws RuntimeException when the record could not be queued
   */
  void publishDeleted(UUID sourceId, String groupKey, boolean found);

  /**
   * The group is created, again or anew: the data plane forgets it was gone upstream, so it records
   * the joins reported from then on. Memberships the group's retirement ended stay ended.
   *
   * @param creation what the create did to the group, so the data plane tells browsers of a new
   *     group
   * @throws RuntimeException when the record could not be queued
   */
  void publishReactivated(UUID sourceId, String groupKey, ObjectGroupCreation creation);

  /**
   * The group's name changed: the data plane tells browsers of the group as it now stands.
   *
   * @throws RuntimeException when the record could not be queued
   */
  void publishRenamed(UUID sourceId, String groupKey);
}
