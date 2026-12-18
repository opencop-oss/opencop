// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.policy.media;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.model.media.AttachmentRefusal;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class AttachmentFormatTest {

  private static final long MB = 1_024L * 1_024;

  @ParameterizedTest
  @CsvSource({
    "photo.jpg, 25",
    "scan.jfif, 25",
    "anim.gif, 25",
    "scan.bmp, 25",
    "scan.tiff, 25",
    "icon.svg, 25",
    "brief.pdf, 50",
    "report.docx, 50",
    "data.csv, 50",
    "voice.mp3, 100",
    "voice.m4a, 100",
    "clip.mp4, 250",
    "clip.webm, 250"
  })
  void capsEachFamily(String filename, long expectedMb) {
    assertThat(AttachmentFormat.forFilename(filename).orElseThrow().maxBytes())
        .isEqualTo(expectedMb * MB);
  }

  @Test
  void anAllowlistedNameIsAttachedAsItsFormatWhateverItsCase() {
    assertThat(AttachmentFormat.refusalOfName("Brief.PDF")).isEmpty();
    assertThat(AttachmentFormat.forFilename("Brief.PDF")).contains(AttachmentFormat.PDF);
  }

  @ParameterizedTest
  @CsvSource({
    "macro.docm, MACRO_ENABLED",
    "sheet.xlsm, MACRO_ENABLED",
    "script.exe, UNSUPPORTED_TYPE",
    "roads.kml, UNSUPPORTED_TYPE",
    "no-extension, NO_EXTENSION"
  })
  void aNameOutsideTheAllowlistIsRefusedWithItsReason(String filename, AttachmentRefusal reason) {
    assertThat(AttachmentFormat.refusalOfName(filename)).contains(reason);
    assertThat(AttachmentFormat.forFilename(filename)).isEmpty();
  }

  @Test
  void aFileWithinItsFormatsCapIsAccepted() {
    assertThat(AttachmentFormat.PNG.refusalOfSize(1)).isEmpty();
    assertThat(AttachmentFormat.PNG.refusalOfSize(25 * MB)).isEmpty();
  }

  @Test
  void anEmptyFileIsRefused() {
    assertThat(AttachmentFormat.PNG.refusalOfSize(0)).contains(AttachmentRefusal.EMPTY);
  }

  @Test
  void aFileOverItsFormatsCapIsRefused() {
    assertThat(AttachmentFormat.PNG.refusalOfSize(25 * MB + 1))
        .contains(AttachmentRefusal.TOO_LARGE);
    assertThat(AttachmentFormat.MP4.refusalOfSize(25 * MB + 1)).isEmpty();
  }
}
