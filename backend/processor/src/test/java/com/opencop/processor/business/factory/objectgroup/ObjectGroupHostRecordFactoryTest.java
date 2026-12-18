// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.factory.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.model.objectgroup.ObjectGroupDeleted;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupReactivated;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupRenamed;
import com.opencop.processor.business.model.objectgroup.ObjectGroupHostRecord;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class ObjectGroupHostRecordFactoryTest {

  private static final UUID SOURCE = UUID.fromString("00000000-0000-4000-8000-000000000d01");
  private static final String GROUP_KEY = "group-alpha";

  /** A record that does not carry what the delete did is read as one that deleted the group. */
  @ParameterizedTest
  @CsvSource({"DELETED, DELETED", "ALREADY_DELETED, ALREADY_DELETED", ", DELETED"})
  void aDeleteIsReadAsWhatTheHostDid(
      ObjectGroupDeleted.Change change, ObjectGroupHostRecord.Kind kind) {
    assertThat(
            ObjectGroupHostRecordFactory.deleted(SOURCE, new ObjectGroupDeleted(GROUP_KEY, change)))
        .isEqualTo(new ObjectGroupHostRecord(SOURCE, GROUP_KEY, kind));
  }

  @Test
  void aRenameIsReadAsOne() {
    assertThat(ObjectGroupHostRecordFactory.renamed(SOURCE, new ObjectGroupRenamed(GROUP_KEY)))
        .isEqualTo(
            new ObjectGroupHostRecord(SOURCE, GROUP_KEY, ObjectGroupHostRecord.Kind.RENAMED));
  }

  /** A record that does not carry what the create did is read as one that made a new group. */
  @ParameterizedTest
  @CsvSource({"CREATED, CREATED", "REACTIVATED, REACTIVATED", "REPEATED, REPEATED", ", CREATED"})
  void aCreateIsReadAsWhatTheHostDid(
      ObjectGroupReactivated.Change change, ObjectGroupHostRecord.Kind kind) {
    assertThat(
            ObjectGroupHostRecordFactory.created(
                SOURCE, new ObjectGroupReactivated(GROUP_KEY, change)))
        .isEqualTo(new ObjectGroupHostRecord(SOURCE, GROUP_KEY, kind));
  }
}
