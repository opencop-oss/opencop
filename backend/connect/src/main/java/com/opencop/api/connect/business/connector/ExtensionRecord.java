// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.connector;

import com.opencop.core.sdk.business.model.integration.connection.extension.ConnectionRecord;
import java.util.Objects;

/**
 * A record one of the connection's integration extensions keeps on it. What these hold is what the
 * connection's on-connect actions work from, so a change to any of them runs the actions again.
 */
public record ExtensionRecord(String extensionId, ConnectionRecord stored) {

  public ExtensionRecord {
    Objects.requireNonNull(extensionId, "extensionId");
    Objects.requireNonNull(stored, "stored");
  }
}
