// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.ports.business.usecase.event;

/**
 * An imported file the store could not read, or whose icons it did not take. The record is not
 * faulty, so it is dead-lettered as an infrastructure failure, to replay once the store is back.
 */
public class ImportBlobAccessException extends RuntimeException {

  public ImportBlobAccessException(String message, Throwable cause) {
    super(message, cause);
  }
}
