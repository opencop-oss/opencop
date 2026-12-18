// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Core's group records travel through the raw topic as JSON, and a record that does not carry its
 * change is read too.
 */
class ObjectGroupRecordsTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String RECORD_WITHOUT_CHANGE = "{\"groupKey\":\"alpha\"}";

  @Test
  void aReactivationIsReadBackWithTheChangeCoreMade() {
    var published = new ObjectGroupReactivated("alpha", ObjectGroupReactivated.Change.REPEATED);

    var read = JSON.readValue(JSON.writeValueAsString(published), ObjectGroupReactivated.class);

    assertThat(read).isEqualTo(published);
  }

  @Test
  void aDeletionIsReadBackWithTheChangeCoreMade() {
    var published = new ObjectGroupDeleted("alpha", ObjectGroupDeleted.Change.ALREADY_DELETED);

    var read = JSON.readValue(JSON.writeValueAsString(published), ObjectGroupDeleted.class);

    assertThat(read).isEqualTo(published);
  }

  @Test
  void aRenameIsReadBackAsPublished() {
    var published = new ObjectGroupRenamed("alpha");

    var read = JSON.readValue(JSON.writeValueAsString(published), ObjectGroupRenamed.class);

    assertThat(read).isEqualTo(published);
  }

  @Test
  void aRecordWithoutItsChangeIsReadWithoutOne() {
    assertThat(JSON.readValue(RECORD_WITHOUT_CHANGE, ObjectGroupReactivated.class).change())
        .isNull();
    assertThat(JSON.readValue(RECORD_WITHOUT_CHANGE, ObjectGroupDeleted.class).change()).isNull();
  }
}
