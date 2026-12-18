// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * The announcement travels as JSON between the processor and the websocket, which may run different
 * versions during a deploy: each operation names its kind by a stable word.
 */
class ObjectGroupAnnouncementTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000b01");
  private static final UUID GROUP_ID = UUID.fromString("00000000-0000-4000-8000-000000000b02");
  private static final String GROUP_KEY = "group-alpha";

  @Test
  void everyOperationIsReadBackAsItWasAnnounced() {
    var announced =
        new ObjectGroupAnnouncement(
            SOURCE_ID,
            7,
            List.of(
                new ObjectGroupOperation.Joined("object-1", GROUP_KEY),
                new ObjectGroupOperation.Left("object-2", GROUP_KEY),
                new ObjectGroupOperation.Emptied(GROUP_KEY),
                new ObjectGroupOperation.GroupRemoved(GROUP_KEY),
                new ObjectGroupOperation.Members(GROUP_KEY, List.of("object-1", "object-2")),
                new ObjectGroupOperation.Group(
                    new ObjectGroup(
                        GROUP_ID, GROUP_KEY, "Alpha", ObjectGroupState.RETIRED, true))));

    var read = JSON.readValue(JSON.writeValueAsString(announced), ObjectGroupAnnouncement.class);

    assertThat(read).isEqualTo(announced);
  }

  @Test
  void eachOperationNamesItsKindByAStableWord() {
    var announced =
        new ObjectGroupAnnouncement(
            SOURCE_ID,
            1,
            List.of(
                new ObjectGroupOperation.Joined("object-1", GROUP_KEY),
                new ObjectGroupOperation.Left("object-1", GROUP_KEY),
                new ObjectGroupOperation.Emptied(GROUP_KEY),
                new ObjectGroupOperation.GroupRemoved(GROUP_KEY),
                new ObjectGroupOperation.Members(GROUP_KEY, List.of("object-1")),
                new ObjectGroupOperation.Group(
                    new ObjectGroup(
                        GROUP_ID, GROUP_KEY, "Alpha", ObjectGroupState.ACTIVE, false))));

    var operations = JSON.readTree(JSON.writeValueAsString(announced)).get("operations");

    assertThat(operations.valueStream().map(operation -> operation.get("op").asString()))
        .containsExactly("joined", "left", "emptied", "group-removed", "members", "group");
  }
}
