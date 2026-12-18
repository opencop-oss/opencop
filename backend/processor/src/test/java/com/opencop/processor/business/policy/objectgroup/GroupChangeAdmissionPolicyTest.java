// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.policy.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.ConnectionWriteAccess;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.processor.business.model.objectgroup.ObjectGroupHostRecord;
import com.opencop.processor.business.model.objectgroup.ReportedGroupChanges;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class GroupChangeAdmissionPolicyTest {

  private static final UUID SOURCE = UUID.fromString("5d0c2b6e-1f3a-4b7c-9d8e-0a1b2c3d4e5f");
  private static final UUID REPORTER = UUID.fromString("4de74721-1dcc-4ce4-8124-c82a284f3a62");
  private static final UUID OTHER = UUID.fromString("6c1f0f6e-0c38-4a5b-9c0e-3f4d2b8a7e91");
  private static final String GROUP = "group-alpha";
  private static final ConnectionWriteAccess DELETED =
      new ConnectionWriteAccess.Refused(ConnectionRefusal.DELETED);

  @Test
  void anIntegrationsReportNeedsTheSourceLiveAndBoundToIt() {
    var report = new ReportedGroupChanges(SOURCE, REPORTER, List.of(GroupChange.retire(GROUP)));

    assertThat(GroupChangeAdmissionPolicy.access(report, held(false, REPORTER)))
        .isEqualTo(ConnectionWriteAccess.GRANTED);
    assertThat(GroupChangeAdmissionPolicy.access(report, held(false, OTHER)))
        .isEqualTo(new ConnectionWriteAccess.Refused(ConnectionRefusal.REBOUND));
    assertThat(GroupChangeAdmissionPolicy.access(report, held(true, REPORTER))).isEqualTo(DELETED);
    assertThat(GroupChangeAdmissionPolicy.access(report, Optional.empty())).isEqualTo(DELETED);
  }

  /** Core's records are not an integration's writes, whatever the source is bound to. */
  @Test
  void coresOwnGroupRecordsNeedTheSourceLiveOnly() {
    var deleted = new ObjectGroupHostRecord(SOURCE, GROUP, ObjectGroupHostRecord.Kind.DELETED);

    assertThat(GroupChangeAdmissionPolicy.access(deleted, held(false, OTHER)))
        .isEqualTo(ConnectionWriteAccess.GRANTED);
    assertThat(GroupChangeAdmissionPolicy.access(deleted, held(true, OTHER))).isEqualTo(DELETED);
    assertThat(GroupChangeAdmissionPolicy.access(deleted, Optional.empty())).isEqualTo(DELETED);
  }

  /** A record published before records named their integration. */
  @Test
  void aReportNamingNoIntegrationNeedsTheSourceLiveOnly() {
    var report = new ReportedGroupChanges(SOURCE, null, List.of(GroupChange.retire(GROUP)));

    assertThat(GroupChangeAdmissionPolicy.access(report, held(false, OTHER)))
        .isEqualTo(ConnectionWriteAccess.GRANTED);
    assertThat(GroupChangeAdmissionPolicy.access(report, held(true, OTHER))).isEqualTo(DELETED);
  }

  private static Optional<HeldConnection> held(boolean archived, UUID integrationId) {
    return Optional.of(new HeldConnection(archived, integrationId));
  }
}
