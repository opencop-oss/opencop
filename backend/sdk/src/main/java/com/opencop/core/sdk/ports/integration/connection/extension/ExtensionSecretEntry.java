// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.extension;

import java.util.Map;

/**
 * The one secret entry the host assigns an extension on a connection, to read, for secrets that are
 * not part of the connection's setup, such as a password a user gave once. The extension owns the
 * shape of its entries; the host chooses where the entry lives, so it can never reach another's.
 *
 * <p>Archiving the connection deletes the entry, once its delete hooks have run.
 *
 * @see WritableExtensionSecretEntry
 */
public interface ExtensionSecretEntry {

  /** The entry's secrets, empty when nothing is stored. */
  Map<String, String> read();
}
