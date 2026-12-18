// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.http;

import java.nio.charset.StandardCharsets;
import org.springframework.http.ContentDisposition;

/** The Content-Disposition a download is answered with, whoever serves its bytes. */
public final class AttachmentDisposition {

  private static final String DEFAULT_FILENAME = "download";

  private AttachmentDisposition() {}

  /**
   * An attachment offered under the name, made safe: the header encodes what is left. Without a
   * name, it is offered as "download".
   */
  public static String of(String filename) {
    return ContentDisposition.attachment()
        .filename(safeFilename(filename == null ? "" : filename), StandardCharsets.UTF_8)
        .build()
        .toString();
  }

  /**
   * The name a caller is offered: the last segment only, so it cannot name a folder, without the
   * control characters that could split the header or the invisible format characters, such as a
   * right-to-left override, that could disguise its extension.
   */
  private static String safeFilename(String filename) {
    var lastSegment =
        filename.substring(Math.max(filename.lastIndexOf('/'), filename.lastIndexOf('\\')) + 1);
    var safe =
        lastSegment
            .codePoints()
            .filter(point -> !isHiddenCharacter(point))
            .collect(StringBuilder::new, StringBuilder::appendCodePoint, StringBuilder::append)
            .toString()
            .strip();
    return safe.isEmpty() ? DEFAULT_FILENAME : safe;
  }

  private static boolean isHiddenCharacter(int codePoint) {
    return Character.isISOControl(codePoint) || Character.getType(codePoint) == Character.FORMAT;
  }
}
