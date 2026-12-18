// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.usecase.file;

import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;
import java.util.UUID;

/**
 * The files integrations keep on the connections this instance runs, for the connections' tasks to
 * store and read as the integrations' extensions do.
 */
public interface ConnectionFileStores {

  /**
   * The integration's files on one connection, stored or deleted only while the connection is live
   * and bound to the integration.
   */
  WritableConnectionFiles of(UUID sourceId, UUID integrationId);
}
