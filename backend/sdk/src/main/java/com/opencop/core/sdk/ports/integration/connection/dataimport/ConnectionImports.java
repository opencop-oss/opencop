// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.dataimport;

import com.opencop.core.sdk.model.dataimport.FileImport;
import java.util.List;
import java.util.UUID;

/**
 * How a capability imports content into its connection's source. What an import produced is hidden
 * or forgotten by its id, through {@link ConnectionImportInstructions}.
 */
public interface ConnectionImports {

  /**
   * Publishes an import's content as the import's: its payloads for the connection's own ingress
   * mapper, then its files, each read by the mapper it names, in the order given and after what the
   * connection published before. The host stamps the connection as each message's source and key,
   * whatever a payload holds, and records every object it maps as produced by the import. It
   * returns once the broker acknowledged all of it, so an instruction about the import sent after
   * comes after all of it. A file must stay kept until the host has read it: one deleted before is
   * never imported.
   *
   * @param importId the import the content belongs to; the same for every publish of one import
   * @param payloads payloads for the connection's ingress mapper, one message each
   * @param files files the connection's integration keeps on it
   * @throws IllegalStateException once the call the facility was lent for is over
   * @throws RuntimeException when the broker did not acknowledge all of it, or the wait was
   *     interrupted, which keeps the thread's interrupt. What was acknowledged stays published, so
   *     a retry publishes under the same import again.
   */
  void publish(UUID importId, List<byte[]> payloads, List<FileImport> files);
}
