// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.model.integration.connection.extension;

/**
 * What one extension may store on one connection.
 *
 * @param maxDocumentBytes the largest document, as stored JSON
 * @param maxRecords the most records, across all of the extension's collections
 */
public record RecordLimits(long maxDocumentBytes, int maxRecords) {

  /** 64 KiB per document and 1,000 records: the host's defaults, wherever it writes records. */
  public static final RecordLimits DEFAULT = new RecordLimits(64L * 1024, 1_000);

  public RecordLimits {
    if (maxDocumentBytes < 1 || maxRecords < 1) {
      throw new IllegalArgumentException("Record limits must be positive");
    }
  }
}
