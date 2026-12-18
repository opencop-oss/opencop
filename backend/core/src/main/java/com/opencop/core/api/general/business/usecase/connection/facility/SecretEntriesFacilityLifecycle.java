// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.facility;

import com.opencop.core.api.general.business.model.connection.facility.ConnectionFacility;
import com.opencop.core.api.general.business.usecase.connection.extension.secret.ExtensionSecretEntries;
import java.util.UUID;

/**
 * The secret entry each of a connection's extensions keeps. None reads its entry again once the
 * connection is deleted, after its delete hooks ran, or leaves the integration, so the entries are
 * retired then, unless the connection is bound to the integration again by that time.
 */
public final class SecretEntriesFacilityLifecycle implements ConnectionFacilityLifecycle {

  private final ExtensionSecretEntries secretEntries;

  public SecretEntriesFacilityLifecycle(ExtensionSecretEntries secretEntries) {
    this.secretEntries = secretEntries;
  }

  @Override
  public ConnectionFacility facility() {
    return ConnectionFacility.SECRET_ENTRIES;
  }

  @Override
  public void afterArchiveCommitted(UUID sourceId, UUID integrationId) {
    if (integrationId != null) {
      secretEntries.retire(sourceId, integrationId);
    }
  }

  @Override
  public void afterIntegrationLeft(UUID sourceId, UUID integrationId) {
    secretEntries.retire(sourceId, integrationId);
  }
}
