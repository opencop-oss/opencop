// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.objectgroup;

import java.util.UUID;

/**
 * What one raw message says about its source's Object Groups: the Group Changes an integration
 * reported for it, or one of the host's records of what it did to a group. All apply in the
 * source's order.
 */
public sealed interface ObjectGroupMessage permits ReportedGroupChanges, ObjectGroupHostRecord {

  UUID source();
}
