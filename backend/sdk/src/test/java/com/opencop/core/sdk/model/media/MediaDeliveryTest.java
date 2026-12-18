// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.media;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class MediaDeliveryTest {

  @ParameterizedTest
  @CsvSource({
    "IMAGE, image/jpeg, photo.jpg, false, false",
    "IMAGE, image/svg+xml, icon.svg, true, false",
    "IMAGE, image/tiff, scan.tiff, true, false",
    "IMAGE, image/gif, anim.gif, false, false",
    "VIDEO, video/mp4, clip.mp4, false, true",
    "AUDIO, audio/mpeg, voice.mp3, false, true",
    "DOCUMENT, application/pdf, brief.pdf, false, false",
    "DOCUMENT, application/vnd.openxmlformats-officedocument.wordprocessingml.document,"
        + " report.docx, true, false",
    "DOCUMENT, text/csv, data.csv, true, false",
    "DOCUMENT, text/markdown, readme.md, true, false",
    "OTHER, application/octet-stream, blob.bin, true, false"
  })
  void of_rendersMediaAndPdfInline_downloadsOtherDocuments(
      MediaContentType contentType,
      String mimeType,
      String filename,
      boolean expectedDownload,
      boolean expectedPlayback) {
    var delivery = MediaDelivery.of(mediaRecord(contentType, mimeType, filename));

    assertEquals(expectedDownload, delivery.download());
    assertEquals(expectedPlayback, delivery.playback());
    assertEquals(filename, delivery.filename());
    assertEquals(mimeType, delivery.contentType());
  }

  /** Whoever stored the type, its case and parameters do not let an SVG render in place. */
  @ParameterizedTest
  @CsvSource(
      delimiter = '|',
      value = {
        "image/svg+xml | true",
        "IMAGE/SVG+XML | true",
        "image/svg+xml; charset=utf-8 | true",
        "image/tiff | true",
        "image/png | false",
        "application/pdf | false"
      })
  void isDownloadedImage_ignoresCaseAndParameters(String mimeType, boolean expected) {
    assertEquals(expected, MediaDelivery.isDownloadedImage(mimeType));
  }

  @Test
  void isDownloadedImage_noTypeRendersInPlace() {
    assertFalse(MediaDelivery.isDownloadedImage(null));
  }

  private static MediaRecord mediaRecord(
      MediaContentType contentType, String mimeType, String name) {
    var owner = UUID.randomUUID();
    return new MediaRecord(
        UUID.randomUUID(),
        "media/key",
        name,
        contentType,
        1,
        MediaAccess.SCOPED,
        owner,
        owner,
        Instant.now(),
        mimeType,
        null,
        null,
        MediaUsage.EVENT_DETAIL,
        MediaStatus.READY);
  }
}
