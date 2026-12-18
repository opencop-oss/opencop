// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.policy.integration.connection.ConnectionWritePolicy;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import java.util.Objects;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The rules every attachment a capability reports follows, a URL or a file: it is attached only
 * while its source is live and bound to the reporting integration, as Group Changes are recorded,
 * and an event holds no more attachments than the limit Core applies to operators.
 */
public final class ReportedAttachmentRules {

  private static final Logger log = LoggerFactory.getLogger(ReportedAttachmentRules.class);

  private final ConnectionWriteGuard guard;
  private final int maxAttachmentsPerEvent;

  public ReportedAttachmentRules(ConnectionWriteGuard guard, int maxAttachmentsPerEvent) {
    this.guard = Objects.requireNonNull(guard, "guard");
    this.maxAttachmentsPerEvent = maxAttachmentsPerEvent;
  }

  /**
   * Whether the integration attaches to the source now, logging why not. Call it in the transaction
   * that writes the attachments: it holds the source until that transaction ends.
   *
   * @param reported what was reported, as the log names it, such as "URLs" or "files"
   */
  public boolean admits(UUID sourceId, UUID integrationId, String reported) {
    var access = ConnectionWritePolicy.access(guard.hold(sourceId), integrationId);
    if (access instanceof ConnectionWriteAccess.Refused(var reason)) {
      log.warn(
          "Ignoring {} attached by integration {} for source {}: {}",
          reported,
          integrationId,
          sourceId,
          reason);
      return false;
    }
    return true;
  }

  /** Whether an event holding that many attachments takes one more. */
  public boolean hasRoom(UUID sourceId, String objectId, long attached) {
    var room = attached < maxAttachmentsPerEvent;
    if (!room) {
      log.debug(
          "Event is at its attachment limit, not attaching: sourceId={}, objectId={}",
          sourceId,
          objectId);
    }
    return room;
  }
}
