// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.dataimport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.opencop.core.sdk.model.dataimport.ImportInstruction.Effect;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupText;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class ImportInstructionTest {

  private static final UUID IMPORT_ID = UUID.fromString("00000000-0000-4000-8000-000000000b01");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-000000000c01");
  private static final String GROUP = "group-alpha";
  private static final ObjectMapper MAPPER = new ObjectMapper();

  @Test
  void eachInstructionHasTheEffectItIsNamedFor() {
    assertThat(ImportInstruction.hide(IMPORT_ID).effect()).isEqualTo(Effect.HIDE);
    assertThat(ImportInstruction.forget(IMPORT_ID).effect()).isEqualTo(Effect.FORGET);
    assertThat(ImportInstruction.join(IMPORT_ID, GROUP, INTEGRATION_ID).effect())
        .isEqualTo(Effect.JOIN);
    assertThat(ImportInstruction.leave(IMPORT_ID, GROUP, INTEGRATION_ID).effect())
        .isEqualTo(Effect.LEAVE);
  }

  /** A record a newer host wrote, of a kind this one does not know, fails rather than guesses. */
  @Test
  void anUnknownKindIsRefused() {
    var unknown = new ImportInstruction("replace", IMPORT_ID, null, null);

    assertThatThrownBy(unknown::effect).isInstanceOf(IllegalArgumentException.class);
  }

  /** As a Group Change's is, so a task naming a group the host cannot record fails at once. */
  @Test
  void aGroupKeyTheHostCannotRecordIsRefused() {
    var tooLong = "g".repeat(ObjectGroupText.MAX_LENGTH + 1);

    assertThatThrownBy(() -> ImportInstruction.join(IMPORT_ID, tooLong, INTEGRATION_ID))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> ImportInstruction.leave(IMPORT_ID, "", INTEGRATION_ID))
        .isInstanceOf(IllegalArgumentException.class);
  }

  /** The kind travels as a stable word, so a record in a topic reads after a class moves. */
  @Test
  void travelsAsItsKindAndImportId() {
    var json = MAPPER.writeValueAsString(ImportInstruction.hide(IMPORT_ID));

    assertThat(json).isEqualTo("{\"kind\":\"hide\",\"importId\":\"" + IMPORT_ID + "\"}");
    assertThat(MAPPER.readValue(json, ImportInstruction.class))
        .isEqualTo(ImportInstruction.hide(IMPORT_ID));
  }

  @Test
  void aGroupChangeTravelsWithItsGroupAndTheIntegrationThatReportedIt() {
    var json = MAPPER.writeValueAsString(ImportInstruction.leave(IMPORT_ID, GROUP, INTEGRATION_ID));

    assertThat(json)
        .isEqualTo(
            "{\"kind\":\"leave\",\"importId\":\"%s\",\"groupKey\":\"%s\",\"integrationId\":\"%s\"}"
                .formatted(IMPORT_ID, GROUP, INTEGRATION_ID));
    assertThat(MAPPER.readValue(json, ImportInstruction.class))
        .isEqualTo(ImportInstruction.leave(IMPORT_ID, GROUP, INTEGRATION_ID));
  }
}
