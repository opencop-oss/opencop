// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.ports.gateway.dataimport;

import com.opencop.core.sdk.model.dataimport.FileImport;
import java.util.List;
import java.util.UUID;

/** Publishes what a connection's tasks import into its source, in order with what it received. */
public interface ImportPublisher {

  /**
   * Publishes an import's content: its payloads for the source's own mapper, then the files the
   * integration keeps on the connection, each for the mapper it names to map onto the source, all
   * as the import's. It returns once the broker acknowledged all of it, and throws when it did not.
   */
  void publish(
      UUID sourceId,
      UUID integrationId,
      UUID importId,
      List<byte[]> payloads,
      List<FileImport> files);
}
