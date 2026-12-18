// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.dataimport;

import java.util.UUID;

/**
 * Which objects each of a source's imports produced, as the processor recorded them, seen from the
 * host that ends a source: the processor writes the records, and the host forgets a source's all at
 * once.
 */
public interface SourceImportRecords {

  /** Forgets every import of the source. */
  void forgetSource(UUID sourceId);
}
