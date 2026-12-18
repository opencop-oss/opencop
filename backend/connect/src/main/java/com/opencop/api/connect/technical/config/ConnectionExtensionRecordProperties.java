// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.config;

import com.opencop.core.sdk.business.model.integration.connection.extension.RecordLimits;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * What one extension may store on one connection, as tasks write its records. The properties are
 * Core's own, so one setting bounds the extension's operations and its connection's tasks alike.
 */
@ConfigurationProperties(prefix = ConnectionExtensionRecordProperties.PREFIX)
public class ConnectionExtensionRecordProperties {

  public static final String PREFIX = "opencop.connection-extensions.records";

  private long maxDocumentBytes = RecordLimits.DEFAULT.maxDocumentBytes();
  private int maxPerExtension = RecordLimits.DEFAULT.maxRecords();

  /**
   * @throws IllegalArgumentException when a limit is not positive
   */
  public RecordLimits toLimits() {
    return new RecordLimits(maxDocumentBytes, maxPerExtension);
  }

  public long getMaxDocumentBytes() {
    return maxDocumentBytes;
  }

  public void setMaxDocumentBytes(long maxDocumentBytes) {
    this.maxDocumentBytes = maxDocumentBytes;
  }

  public int getMaxPerExtension() {
    return maxPerExtension;
  }

  public void setMaxPerExtension(int maxPerExtension) {
    this.maxPerExtension = maxPerExtension;
  }
}
