// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.objectgroup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * The record is on the wire: one already in the raw topic or its dead-letter topic must still be
 * read as it was written.
 */
class GroupChangesReportedTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String GROUP_KEY = "group-alpha";
  private static final UUID INTEGRATION_ID =
      UUID.fromString("4de74721-1dcc-4ce4-8124-c82a284f3a62");

  @Test
  void everyKindOfChangeIsReadBackAsItWasReported() {
    var reported =
        List.of(
            GroupChange.members(GROUP_KEY, new LinkedHashSet<>(List.of("object-2", "object-1"))),
            GroupChange.members(GROUP_KEY, Set.of("object-4"), GroupChange.Orphans.HIDE),
            GroupChange.join("object-3", GROUP_KEY),
            GroupChange.leave("object-1", GROUP_KEY),
            GroupChange.retire(GROUP_KEY));

    var read =
        JSON.readValue(
            JSON.writeValueAsBytes(GroupChangesReported.of(INTEGRATION_ID, reported)),
            GroupChangesReported.class);

    assertThat(read.integrationId()).isEqualTo(INTEGRATION_ID);
    assertThat(read.groupChanges()).isEqualTo(reported);
    assertThat(((GroupChange.Members) read.groupChanges().getFirst()).objectIds())
        .containsExactly("object-2", "object-1");
  }

  @Test
  void eachChangeIsNamedByAStableWordAndCarriesOnlyWhatItsKindNames() {
    var reported =
        List.of(
            GroupChange.members(GROUP_KEY, new LinkedHashSet<>(List.of("object-1"))),
            GroupChange.members(GROUP_KEY, Set.of("object-1"), GroupChange.Orphans.HIDE),
            GroupChange.join("object-3", GROUP_KEY),
            GroupChange.leave("object-1", GROUP_KEY),
            GroupChange.retire(GROUP_KEY));

    assertThat(JSON.writeValueAsString(GroupChangesReported.of(INTEGRATION_ID, reported)))
        .isEqualTo(
            "{\"integrationId\":\"4de74721-1dcc-4ce4-8124-c82a284f3a62\",\"changes\":["
                + "{\"kind\":\"members\",\"groupKey\":\"group-alpha\",\"objectIds\":[\"object-1\"]},"
                + "{\"kind\":\"members\",\"groupKey\":\"group-alpha\",\"objectIds\":[\"object-1\"],"
                + "\"orphans\":\"hide\"},"
                + "{\"kind\":\"join\",\"groupKey\":\"group-alpha\",\"objectId\":\"object-3\"},"
                + "{\"kind\":\"leave\",\"groupKey\":\"group-alpha\",\"objectId\":\"object-1\"},"
                + "{\"kind\":\"retire\",\"groupKey\":\"group-alpha\"}]}");
  }

  /** A record published before records named their integration is still read, without one. */
  @Test
  void aRecordThatNamesNoIntegrationIsReadWithNone() {
    var read =
        JSON.readValue(
            "{\"changes\":[{\"kind\":\"retire\",\"groupKey\":\"group-alpha\"}]}",
            GroupChangesReported.class);

    assertThat(read.integrationId()).isNull();
    assertThat(read.groupChanges()).containsExactly(GroupChange.retire(GROUP_KEY));
  }

  /** A member list written before it could ask to hide what it leaves out keeps it on the map. */
  @Test
  void aMemberListThatSaysNothingOfOrphansKeepsThem() {
    var read =
        JSON.readValue(
            "{\"changes\":[{\"kind\":\"members\",\"groupKey\":\"group-alpha\","
                + "\"objectIds\":[\"object-1\"]}]}",
            GroupChangesReported.class);

    assertThat(read.groupChanges())
        .containsExactly(
            GroupChange.members(GROUP_KEY, Set.of("object-1"), GroupChange.Orphans.KEEP));
  }

  @Test
  void anOrphansChoiceThisHostDoesNotKnowFailsTheRecord() {
    var unknown =
        JSON.readValue(
            "{\"changes\":[{\"kind\":\"members\",\"groupKey\":\"g\",\"objectIds\":[],"
                + "\"orphans\":\"expire\"}]}",
            GroupChangesReported.class);

    assertThatThrownBy(unknown::groupChanges)
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("expire");
  }

  @Test
  void aChangeTheHostCannotRecordFailsTheRecordAsAMappersWould() {
    var blankKey =
        JSON.readValue(
            "{\"changes\":[{\"kind\":\"retire\",\"groupKey\":\" \"}]}", GroupChangesReported.class);

    assertThatThrownBy(blankKey::groupChanges)
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("groupKey");
  }

  @Test
  void aKindThisHostDoesNotKnowFailsTheRecord() {
    var unknown =
        JSON.readValue(
            "{\"changes\":[{\"kind\":\"rename\",\"groupKey\":\"g\"}]}", GroupChangesReported.class);

    assertThatThrownBy(unknown::groupChanges)
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("rename");
  }
}
