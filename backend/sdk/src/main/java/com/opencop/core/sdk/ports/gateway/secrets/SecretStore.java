// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.secrets;

import java.util.Map;
import java.util.Optional;
import java.util.Set;

public interface SecretStore {

  Map<String, String> read(String ref);

  /**
   * Returns the document (even when it has no fields), or empty for confirmed absence.
   *
   * @throws SecretReadException when the store cannot establish either outcome
   */
  Optional<Map<String, String>> readConfirmed(String ref);

  Map<String, String> patch(String ref, Map<String, String> upserts, Set<String> removeKeys);

  void deleteAllVersions(String ref);
}
