// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.gateway.objectgroup;

import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import java.util.List;
import java.util.UUID;

/**
 * Publishes the Group Changes an extension reported for a source, in order with the source's own
 * messages and with Core's records about its groups, for the processor to record as the source's
 * memberships.
 */
public interface GroupChangeReportPublisher {

  /**
   * Publishes the changes together, as one record, returning once the broker acknowledged it.
   *
   * @param integrationId the integration whose extension reported the changes, which the processor
   *     records them for only while the connection is bound to it
   * @throws IllegalArgumentException when the changes are larger than one record carries; nothing
   *     is sent
   * @throws RuntimeException when the record could not be queued
   */
  void publish(UUID sourceId, UUID integrationId, List<GroupChange> changes);
}
