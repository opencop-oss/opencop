// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension;

import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;
import com.opencop.core.sdk.business.model.integration.IntegrationConnectionSchemaReference;
import com.opencop.core.sdk.business.model.integration.StableKeySyntax;
import com.opencop.core.sdk.model.connection.spec.ConnectionSpec;
import com.opencop.core.sdk.ports.gateway.secrets.SecretReader;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionExtensionContext;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionObjectGroups;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionRecords;
import com.opencop.core.sdk.ports.integration.connection.extension.ExtensionSecretEntry;
import com.opencop.core.sdk.ports.integration.connection.file.ConnectionFiles;
import java.util.UUID;

/**
 * What an operation that only reads, or a delete hook, is lent: the scope's connection, and each
 * facility as its reader. Each facility is lent when asked for.
 */
class LentExtensionContext implements ConnectionExtensionContext<Object> {

  final ExtensionScope scope;
  final ExtensionFacilities facilities;

  LentExtensionContext(ExtensionScope scope, ExtensionFacilities facilities) {
    this.scope = scope;
    this.facilities = facilities;
  }

  @Override
  public UUID sourceId() {
    return scope.sourceId();
  }

  @Override
  public IntegrationConnectionSchemaReference integration() {
    return scope.integration();
  }

  @Override
  public Object settings() {
    return scope.settings();
  }

  @Override
  public ConnectionSpec setup() {
    return scope.setup();
  }

  @Override
  public SecretReader setupSecrets() {
    return scope.setupSecrets();
  }

  @Override
  public ConnectionRecords records() {
    return facilities.records().lend(scope);
  }

  /**
   * Another extension's records are lent through the same guarded writer, typed as its reader: a
   * plugin runs in the host's process, so the type guards against a mistake, not a hostile plugin.
   */
  @Override
  public ConnectionRecords records(String extensionId) {
    return facilities
        .records()
        .lend(scope.withExtension(StableKeySyntax.requireValid(extensionId, "Extension id")));
  }

  @Override
  public ConnectionFiles files() {
    return facilities.files().lend(scope);
  }

  @Override
  public ConnectionObjectGroups objectGroups() {
    return facilities.objectGroups().lend(scope);
  }

  @Override
  public ExtensionSecretEntry secretEntry() {
    return facilities.secretEntries().lend(scope);
  }

  @Override
  public UUID actingUserId() {
    return scope.caller().userId();
  }
}
