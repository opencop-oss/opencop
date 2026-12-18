// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.storage;

import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;
import java.util.UUID;

/**
 * Where the host keeps the files integrations store for their connections: each connection's files
 * apart, and within it each integration's, so the files of an integration a connection left can go
 * on their own.
 */
public interface ConnectionFileStorage {

  /** The files the integration keeps on one connection, and only those. */
  WritableConnectionFiles forConnection(UUID sourceId, UUID integrationId);

  /** Deletes every file a deleted connection kept, whatever integration stored it. */
  void deleteAll(UUID sourceId);

  /** Deletes the files an integration kept on a connection that left it. */
  void deleteAll(UUID sourceId, UUID integrationId);
}
