// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension;

import com.opencop.core.sdk.ports.gateway.secrets.SecretReader;
import java.util.Map;
import java.util.Set;

/**
 * Reads the secret material a connection's setup references, which its own integration stored, and
 * nothing else: any other ref reads nothing, so an extension can never read another connection's.
 */
public final class SetupSecretsUsecase implements SecretReader {

  private final Set<String> referenced;
  private final SecretReader secrets;

  public SetupSecretsUsecase(Set<String> referenced, SecretReader secrets) {
    this.referenced = Set.copyOf(referenced);
    this.secrets = secrets;
  }

  @Override
  public Map<String, String> read(String ref) {
    return referenced.contains(ref) ? secrets.read(ref) : null;
  }
}
