// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.dataimport;

import java.util.UUID;

/**
 * What a capability says about its connection's imports by their id, never by the objects they
 * produced: the host records which objects each import produced, and acts on them. An instruction
 * is applied after every import the connection published before it, since an import's publish
 * returns only once the broker acknowledged it.
 */
public interface ConnectionImportInstructions {

  /**
   * Takes everything the import produced off the live map, objects updated since included, then
   * forgets those objects. An import the host has no record of, or forgot, hides nothing.
   */
  void hide(UUID importId);

  /** Forgets which objects the import produced, leaving them as they are. */
  void forget(UUID importId);
}
