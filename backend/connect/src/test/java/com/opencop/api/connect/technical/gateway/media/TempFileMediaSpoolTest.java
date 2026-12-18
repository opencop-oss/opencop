// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.NoSuchFileException;
import org.junit.jupiter.api.Test;

class TempFileMediaSpoolTest {

  /** {@code printf abc | sha256sum} */
  private static final String ABC_SHA256 =
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

  private final TempFileMediaSpool spool = new TempFileMediaSpool();

  @Test
  void spoolsTheContentMeasuredAndHashedToReadAgain() throws Exception {
    var content = "abc".getBytes(StandardCharsets.UTF_8);

    try (var spooled =
        spool.spool(new ByteArrayInputStream(content), content.length).orElseThrow()) {
      assertThat(spooled.sha256()).isEqualTo(ABC_SHA256);
      assertThat(spooled.sizeBytes()).isEqualTo(3);
      try (var again = spooled.open()) {
        assertThat(again.readAllBytes()).isEqualTo(content);
      }
    }
  }

  @Test
  void contentPastTheLimitIsNotSpooled() throws Exception {
    var content = "abcd".getBytes(StandardCharsets.UTF_8);

    assertThat(spool.spool(new ByteArrayInputStream(content), 3)).isEmpty();
  }

  @Test
  void closingDiscardsTheSpooledFile() throws Exception {
    var spooled = spool.spool(new ByteArrayInputStream(new byte[] {1}), 1).orElseThrow();

    spooled.close();

    assertThatThrownBy(spooled::open).isInstanceOf(NoSuchFileException.class);
  }
}
