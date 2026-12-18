// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.policy.mapping;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.junit.jupiter.api.Test;

class MappedObjectIdPolicyTest {

  private static final UUID RECORD = UUID.fromString("00000000-0000-4000-8000-000000000c01");
  private static final UUID OTHER_RECORD = UUID.fromString("00000000-0000-4000-8000-000000000c02");
  private static final UUID IMPORT = UUID.fromString("00000000-0000-4000-8000-000000000c11");
  private static final UUID OTHER_IMPORT = UUID.fromString("00000000-0000-4000-8000-000000000c12");

  /** The same record maps the same features in the same order, so it names the same objects. */
  @Test
  void aFeatureIsTheSameObjectEachTimeItsRecordMapsIt() {
    assertThat(MappedObjectIdPolicy.objectIdOf(RECORD, 0))
        .isEqualTo(MappedObjectIdPolicy.objectIdOf(RECORD, 0));
  }

  @Test
  void anotherPlaceOrAnotherRecordIsAnotherObject() {
    var first = MappedObjectIdPolicy.objectIdOf(RECORD, 0);

    assertThat(MappedObjectIdPolicy.objectIdOf(RECORD, 1)).isNotEqualTo(first);
    assertThat(MappedObjectIdPolicy.objectIdOf(OTHER_RECORD, 0)).isNotEqualTo(first);
  }

  /** However often its import publishes it, a file is mapped as one record; another import not. */
  @Test
  void anImportedFileIsOneRecordPerImportAndFile() {
    var record = MappedObjectIdPolicy.importedFileRecordIdOf(IMPORT, "files/a.kml");

    assertThat(MappedObjectIdPolicy.importedFileRecordIdOf(IMPORT, "files/a.kml"))
        .isEqualTo(record);
    assertThat(MappedObjectIdPolicy.importedFileRecordIdOf(IMPORT, "files/b.kml"))
        .isNotEqualTo(record);
    assertThat(MappedObjectIdPolicy.importedFileRecordIdOf(OTHER_IMPORT, "files/a.kml"))
        .isNotEqualTo(record);
  }
}
