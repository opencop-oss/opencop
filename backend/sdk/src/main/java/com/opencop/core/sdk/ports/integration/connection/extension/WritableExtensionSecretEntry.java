// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.extension;

import java.util.Map;

/**
 * An extension's secret entry on a connection, to replace and delete as well, while the connection
 * is live and bound to the extension's integration.
 */
public interface WritableExtensionSecretEntry extends ExtensionSecretEntry {

  /**
   * Replaces the entry's secrets whole; an empty document deletes it.
   *
   * @throws IllegalArgumentException when a key is blank or a value missing
   * @throws RuntimeException the host's refusal, once the connection is deleted or bound to another
   *     integration; nothing is written
   */
  void replace(Map<String, String> secrets);

  /**
   * Deletes the entry; deleting a missing one does nothing.
   *
   * @throws RuntimeException the host's refusal, once the connection is deleted or bound to another
   *     integration
   */
  void delete();
}
