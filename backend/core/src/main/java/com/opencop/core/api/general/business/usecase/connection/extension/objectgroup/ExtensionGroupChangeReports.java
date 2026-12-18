// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension.objectgroup;

import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;
import com.opencop.core.api.general.business.policy.connection.ConfinedWritePolicy;
import com.opencop.core.api.general.business.usecase.connection.extension.ExtensionFacilityProvider;
import com.opencop.core.api.general.ports.gateway.objectgroup.GroupChangeReportPublisher;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.integration.connection.GroupChangeReports;
import java.util.List;
import java.util.Objects;

/**
 * Changes to the connection's Object Group memberships, as a managing extension's context lends
 * them: reported as the integration the extension was invoked for, only while the connection is
 * live and bound to it, and while the host's write guard holds it, so archiving the connection or
 * moving it to another integration waits for changes being sent, and refuses the changes after it.
 * They go through the sender of Core's own records about the connection's groups, so the processor
 * records them before what the operation does to those groups next.
 */
public final class ExtensionGroupChangeReports
    implements ExtensionFacilityProvider<GroupChangeReports> {

  private static final String OPERATION = "report connection group changes";

  private final GroupChangeReportPublisher publisher;
  private final GuardedConnectionWrites guardedWrites;

  public ExtensionGroupChangeReports(
      GroupChangeReportPublisher publisher, GuardedConnectionWrites guardedWrites) {
    this.publisher = Objects.requireNonNull(publisher, "publisher");
    this.guardedWrites = Objects.requireNonNull(guardedWrites, "guardedWrites");
  }

  /**
   * Sends the changes holding the connection: no write scope is held, as a report reads nothing of
   * the connection before it is sent.
   */
  @Override
  public GroupChangeReports lend(ExtensionScope scope) {
    var sourceId = scope.sourceId();
    var invoked = scope.integration();
    return changes -> {
      var reported = List.copyOf(Objects.requireNonNull(changes, "changes"));
      guardedWrites.<Void>holding(
          sourceId,
          held -> {
            ConfinedWritePolicy.assertGranted(held, invoked, OPERATION);
            publisher.publish(sourceId, invoked.integrationId(), reported);
            return null;
          });
    };
  }
}
