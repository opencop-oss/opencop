// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension;

import com.opencop.core.api.general.business.model.connection.extension.ExtensionScope;
import com.opencop.core.sdk.ports.integration.connection.GroupChangeReports;
import com.opencop.core.sdk.ports.integration.connection.dataimport.ConnectionImportInstructions;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import com.opencop.core.sdk.ports.integration.connection.extension.ManagingExtensionContext;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionObjectGroups;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionRecords;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableExtensionSecretEntry;
import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;

/**
 * What an operation that manages the connection is lent: each facility as its writer, tasks, import
 * instructions and Group Change reports.
 */
final class LentManagingExtensionContext extends LentExtensionContext
    implements ManagingExtensionContext<Object> {

  LentManagingExtensionContext(ExtensionScope scope, ExtensionFacilities facilities) {
    super(scope, facilities);
  }

  @Override
  public WritableConnectionRecords records() {
    return facilities.records().lend(scope);
  }

  @Override
  public WritableConnectionFiles files() {
    return facilities.files().lend(scope);
  }

  @Override
  public WritableConnectionObjectGroups objectGroups() {
    return facilities.objectGroups().lend(scope);
  }

  @Override
  public WritableExtensionSecretEntry secretEntry() {
    return facilities.secretEntries().lend(scope);
  }

  @Override
  public ConnectionTasks tasks() {
    return facilities.tasks().lend(scope);
  }

  @Override
  public ConnectionImportInstructions importInstructions() {
    return facilities.importInstructions().lend(scope);
  }

  @Override
  public GroupChangeReports groupChanges() {
    return facilities.groupChanges().lend(scope);
  }
}
