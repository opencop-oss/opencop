// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.extension;

import com.opencop.core.sdk.ports.integration.connection.GroupChangeReports;
import com.opencop.core.sdk.ports.integration.connection.dataimport.ConnectionImportInstructions;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionObjectGroups;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableConnectionRecords;
import com.opencop.core.sdk.ports.integration.connection.extension.WritableExtensionSecretEntry;
import com.opencop.core.sdk.ports.integration.connection.file.WritableConnectionFiles;
import java.util.Objects;

/** The facilities the host lends extensions, one provider each. */
public record ExtensionFacilities(
    ExtensionFacilityProvider<WritableConnectionRecords> records,
    ExtensionFacilityProvider<WritableConnectionFiles> files,
    ExtensionFacilityProvider<WritableConnectionObjectGroups> objectGroups,
    ExtensionFacilityProvider<WritableExtensionSecretEntry> secretEntries,
    ExtensionFacilityProvider<ConnectionTasks> tasks,
    ExtensionFacilityProvider<ConnectionImportInstructions> importInstructions,
    ExtensionFacilityProvider<GroupChangeReports> groupChanges) {

  public ExtensionFacilities {
    Objects.requireNonNull(records, "records");
    Objects.requireNonNull(files, "files");
    Objects.requireNonNull(objectGroups, "objectGroups");
    Objects.requireNonNull(secretEntries, "secretEntries");
    Objects.requireNonNull(tasks, "tasks");
    Objects.requireNonNull(importInstructions, "importInstructions");
    Objects.requireNonNull(groupChanges, "groupChanges");
  }
}
