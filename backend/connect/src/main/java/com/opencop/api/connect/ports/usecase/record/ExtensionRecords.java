// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.usecase.record;

import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionRecords;
import java.util.UUID;

/**
 * The records integrations' extensions keep on the connections this instance runs, for the
 * connections' tasks to read and write as the extensions' own operations do.
 */
public interface ExtensionRecords {

  /**
   * One extension's records on one connection, written for the connection's integration and within
   * the host's limits.
   */
  WritableConnectionRecords of(
      UUID sourceId, IntegrationConnectionSchemaReference integration, String extensionId);
}
