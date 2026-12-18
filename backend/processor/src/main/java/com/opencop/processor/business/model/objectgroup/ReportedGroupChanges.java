// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.objectgroup;

import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * The Group Changes reported for a source by one raw message: by its mapper, by a capability of its
 * connection, or by an extension operation managing it, in the order they were reported.
 *
 * @param integrationId the integration whose mapper, capability or extension operation reported
 *     them; null only for an on-connect action's record published before records named it, since
 *     only an integration's mapper, run while its profile names that integration, can report them
 */
public record ReportedGroupChanges(UUID source, UUID integrationId, List<GroupChange> changes)
    implements ObjectGroupMessage {

  public ReportedGroupChanges {
    Objects.requireNonNull(source, "source");
    changes = List.copyOf(Objects.requireNonNull(changes, "changes"));
  }
}
