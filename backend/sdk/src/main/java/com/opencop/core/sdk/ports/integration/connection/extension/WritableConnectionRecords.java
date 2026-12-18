// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.extension;

import com.opencop.core.sdk.business.model.integration.connection.extension.ConnectionRecord;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExpectedRevision;
import java.util.Map;

/**
 * The records one extension keeps on one connection, to read and write. Each write is checked
 * against the record's expected revision, within the host's caps, while the connection is live and
 * bound to the extension's integration.
 */
public interface WritableConnectionRecords extends ConnectionRecords {

  /**
   * Creates or replaces a record, provided it is at the expected revision.
   *
   * @param document a JSON object, as plain values
   * @return the stored record, with its new revision
   * @throws ConnectionExtensionException with {@link ExtensionFailure#CONFLICT} and the code
   *     {@value #REVISION_CONFLICT} when the record is not at the expected revision, or {@value
   *     #LIMIT_EXCEEDED} when the write would exceed the host's caps
   * @throws IllegalArgumentException when a name is blank or longer than {@value #MAX_NAME_LENGTH}
   * @throws RuntimeException the host's refusal, once the connection is deleted or bound to another
   *     integration; nothing is written
   */
  ConnectionRecord put(
      String collection, String key, Map<String, Object> document, ExpectedRevision expected)
      throws ConnectionExtensionException;

  /**
   * Deletes a record, provided it is at the expected revision. Deleting a missing record with
   * {@link ExpectedRevision#any()} does nothing.
   *
   * @throws ConnectionExtensionException with {@link ExtensionFailure#CONFLICT} and the code
   *     {@value #REVISION_CONFLICT} when the record is not at the expected revision
   * @throws IllegalArgumentException when a name is blank or longer than {@value #MAX_NAME_LENGTH},
   *     or when expecting the record to be absent, which no delete can satisfy
   * @throws RuntimeException the host's refusal, once the connection is deleted or bound to another
   *     integration; nothing is deleted
   */
  void delete(String collection, String key, ExpectedRevision expected)
      throws ConnectionExtensionException;
}
