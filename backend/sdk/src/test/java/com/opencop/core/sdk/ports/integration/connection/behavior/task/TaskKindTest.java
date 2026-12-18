// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.behavior.task;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import org.junit.jupiter.api.Test;

class TaskKindTest {

  private record FetchFile(String fileId) {}

  private record Other(String fileId) {}

  private static final TaskKind<FetchFile> FETCH_FILE =
      TaskKind.of("fetch-file", FetchFile.class, FetchFile::fileId);

  @Test
  void aPayloadIsDeduplicatedByTheWorkItsKindSaysItNames() {
    assertThat(FETCH_FILE.dedupeKey(new FetchFile("file-1"))).isEqualTo("file-1");
  }

  @Test
  void aKindIsNamedByAStableKey() {
    assertThatIllegalArgumentException()
        .isThrownBy(() -> TaskKind.of("Fetch File", FetchFile.class, FetchFile::fileId))
        .withMessageContaining("lowercase kebab-case");
  }

  @Test
  void aKeyTheHostCannotStoreIsRefusedAsTheKindComputesIt() {
    var longest = "k".repeat(ConnectionTasks.MAX_DEDUPE_KEY_LENGTH);

    assertThat(FETCH_FILE.dedupeKey(new FetchFile(longest))).isEqualTo(longest);
    assertThatIllegalArgumentException()
        .isThrownBy(() -> FETCH_FILE.dedupeKey(new FetchFile(longest + "k")))
        .withMessageContaining("dedupe key");
    assertThatIllegalArgumentException()
        .isThrownBy(() -> FETCH_FILE.dedupeKey(new FetchFile(" ")))
        .withMessageContaining("dedupe key");
    assertThatIllegalArgumentException()
        .isThrownBy(() -> FETCH_FILE.dedupeKey(new FetchFile(null)))
        .withMessageContaining("dedupe key");
  }

  /** A field a stored payload lacks is read as null, which no primitive holds. */
  @Test
  void aPayloadDeclaresNoPrimitiveField() {
    record Counted(String fileId, int count) {}

    assertThatIllegalArgumentException()
        .isThrownBy(() -> TaskKind.of("count-files", Counted.class, Counted::fileId))
        .withMessageContaining("primitive");
  }

  @Test
  void aPayloadOfAnotherRecordIsNotOfTheKind() {
    assertThatIllegalArgumentException()
        .isThrownBy(() -> FETCH_FILE.dedupeKey(new Other("file-1")))
        .withMessageContaining("FetchFile");
  }
}
