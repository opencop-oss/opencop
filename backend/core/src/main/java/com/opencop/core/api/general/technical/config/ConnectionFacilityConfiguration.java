// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.config;

import com.opencop.core.api.general.business.usecase.connection.extension.secret.ExtensionSecretEntries;
import com.opencop.core.api.general.business.usecase.connection.facility.ConnectionFacilities;
import com.opencop.core.api.general.business.usecase.connection.facility.ConnectionFacilityLifecycle;
import com.opencop.core.api.general.business.usecase.connection.facility.FilesFacilityLifecycle;
import com.opencop.core.api.general.business.usecase.connection.facility.ImportRecordsFacilityLifecycle;
import com.opencop.core.api.general.business.usecase.connection.facility.MembershipsFacilityLifecycle;
import com.opencop.core.api.general.business.usecase.connection.facility.ObjectGroupsFacilityLifecycle;
import com.opencop.core.api.general.business.usecase.connection.facility.RecordsFacilityLifecycle;
import com.opencop.core.api.general.business.usecase.connection.facility.SecretEntriesFacilityLifecycle;
import com.opencop.core.api.general.business.usecase.connection.facility.TasksFacilityLifecycle;
import com.opencop.core.api.general.ports.gateway.objectgroup.ObjectGroupGateway;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.gateway.connection.task.ConnectionTaskStore;
import com.opencop.core.sdk.ports.gateway.dataimport.SourceImportRecords;
import com.opencop.core.sdk.ports.gateway.record.ConnectionRecordGateway;
import com.opencop.core.sdk.ports.gateway.storage.ConnectionFileStorage;
import com.opencop.core.sdk.technical.gateway.db.dataimport.JdbcSourceImportRecords;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Registers what each of a connection's facilities does as the connection is archived or moves to
 * another integration, for the flows that archive, delete and move it.
 */
@Configuration(proxyBeanMethods = false)
public class ConnectionFacilityConfiguration {

  @Bean
  ConnectionFacilityLifecycle recordsFacilityLifecycle(ConnectionRecordGateway records) {
    return new RecordsFacilityLifecycle(records);
  }

  @Bean
  ConnectionFacilityLifecycle objectGroupsFacilityLifecycle(ObjectGroupGateway objectGroups) {
    return new ObjectGroupsFacilityLifecycle(objectGroups);
  }

  @Bean
  ConnectionFacilityLifecycle membershipsFacilityLifecycle(ObjectGroupGateway objectGroups) {
    return new MembershipsFacilityLifecycle(objectGroups);
  }

  @Bean
  ConnectionFacilityLifecycle secretEntriesFacilityLifecycle(
      ExtensionSecretEntries extensionSecretEntries) {
    return new SecretEntriesFacilityLifecycle(extensionSecretEntries);
  }

  @Bean
  ConnectionFacilityLifecycle tasksFacilityLifecycle(ConnectionTaskStore connectionTaskStore) {
    return new TasksFacilityLifecycle(connectionTaskStore);
  }

  @Bean
  ConnectionFacilityLifecycle filesFacilityLifecycle(
      ConnectionFileStorage connectionFileStorage, GuardedConnectionWrites guardedWrites) {
    return new FilesFacilityLifecycle(connectionFileStorage, guardedWrites);
  }

  @Bean
  SourceImportRecords sourceImportRecords(JdbcTemplate jdbcTemplate) {
    return new JdbcSourceImportRecords(jdbcTemplate);
  }

  @Bean
  ConnectionFacilityLifecycle importRecordsFacilityLifecycle(
      SourceImportRecords sourceImportRecords) {
    return new ImportRecordsFacilityLifecycle(sourceImportRecords);
  }

  @Bean
  ConnectionFacilities connectionFacilities(List<ConnectionFacilityLifecycle> lifecycles) {
    return new ConnectionFacilities(lifecycles);
  }
}
