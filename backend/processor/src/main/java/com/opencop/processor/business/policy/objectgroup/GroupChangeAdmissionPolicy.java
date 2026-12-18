// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.policy.objectgroup;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.policy.integration.connection.ConnectionWritePolicy;
import com.opencop.processor.business.model.objectgroup.ObjectGroupHostRecord;
import com.opencop.processor.business.model.objectgroup.ObjectGroupMessage;
import com.opencop.processor.business.model.objectgroup.ReportedGroupChanges;
import java.util.Optional;

/**
 * Decides whether one of a batch's Object Group messages is recorded, given its source as the
 * host's write guard holds it. Group Changes an integration reported need the source live and bound
 * to that integration, so nothing is recorded for an integration the connection left. Core's own
 * group records, and reports that name no integration, need the source live only.
 */
public final class GroupChangeAdmissionPolicy {

  private GroupChangeAdmissionPolicy() {}

  /**
   * @param message one of the batch's messages
   * @param source the message's source as held; empty once it is gone
   */
  public static ConnectionWriteAccess access(
      ObjectGroupMessage message, Optional<HeldConnection> source) {
    return switch (message) {
      case ReportedGroupChanges reported when reported.integrationId() != null ->
          ConnectionWritePolicy.access(source, reported.integrationId());
      case ReportedGroupChanges _, ObjectGroupHostRecord _ ->
          ConnectionWritePolicy.liveness(source);
    };
  }
}
