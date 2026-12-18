// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.connection.facility;

import static org.mockito.Mockito.mock;

import com.opencop.core.api.general.business.usecase.connection.extension.secret.ExtensionSecretEntries;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupGateway;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.model.integration.connection.WriteScope;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.gateway.connection.task.ConnectionTaskStore;
import com.opencop.core.sdk.ports.gateway.dataimport.SourceImportRecords;
import com.opencop.core.sdk.ports.gateway.record.ConnectionRecordGateway;
import com.opencop.core.sdk.ports.gateway.storage.ConnectionFileStorage;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;

/** A connection's facilities as the host registers them, over the stores a test gives. */
public final class ConnectionFacilitiesFixture {

  /**
   * Holds every connection as gone, as it is to a facility once the connection was deleted or left
   * the integration it asks for.
   */
  private static final GuardedConnectionWrites NO_CONNECTION =
      new GuardedConnectionWrites() {
        @Override
        public <T> T holding(UUID sourceId, Function<Optional<HeldConnection>, T> work) {
          return work.apply(Optional.empty());
        }

        @Override
        public <T> T holding(
            UUID sourceId, WriteScope scope, Function<Optional<HeldConnection>, T> work) {
          return work.apply(Optional.empty());
        }
      };

  private ConnectionFacilitiesFixture() {}

  public static ConnectionFacilities facilities(
      ConnectionRecordGateway records,
      ObjectGroupGateway objectGroups,
      ExtensionSecretEntries secretEntries,
      ConnectionTaskStore tasks,
      ConnectionFileStorage files) {
    return new ConnectionFacilities(
        List.of(
            new RecordsFacilityLifecycle(records),
            new ObjectGroupsFacilityLifecycle(objectGroups),
            new MembershipsFacilityLifecycle(objectGroups),
            new SecretEntriesFacilityLifecycle(secretEntries),
            new TasksFacilityLifecycle(tasks),
            new FilesFacilityLifecycle(files, NO_CONNECTION),
            new ImportRecordsFacilityLifecycle(mock(SourceImportRecords.class))));
  }
}
