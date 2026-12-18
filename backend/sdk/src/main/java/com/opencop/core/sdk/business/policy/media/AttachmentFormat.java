// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.business.policy.media;

import com.opencop.core.sdk.model.media.AttachmentRefusal;
import com.opencop.core.sdk.model.media.MediaContentType;
import java.util.Arrays;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

/**
 * The upload rules for event attachments, whoever attaches the file: each format's extensions, the
 * MIME type it is served as, and its family's size cap. Files are typed by extension alone; their
 * contents aren't inspected.
 */
public enum AttachmentFormat {
  JPEG(MediaContentType.IMAGE, "image/jpeg", Set.of("jpg", "jpeg", "jpe", "jfif")),
  PNG(MediaContentType.IMAGE, "image/png", Set.of("png")),
  WEBP(MediaContentType.IMAGE, "image/webp", Set.of("webp")),
  GIF(MediaContentType.IMAGE, "image/gif", Set.of("gif")),
  BMP(MediaContentType.IMAGE, "image/bmp", Set.of("bmp")),
  TIFF(MediaContentType.IMAGE, "image/tiff", Set.of("tif", "tiff")),
  SVG(MediaContentType.IMAGE, "image/svg+xml", Set.of("svg")),

  MP4(MediaContentType.VIDEO, "video/mp4", Set.of("mp4", "m4v")),
  MOV(MediaContentType.VIDEO, "video/quicktime", Set.of("mov")),
  WEBM(MediaContentType.VIDEO, "video/webm", Set.of("webm")),

  MP3(MediaContentType.AUDIO, "audio/mpeg", Set.of("mp3")),
  M4A(MediaContentType.AUDIO, "audio/mp4", Set.of("m4a")),
  WAV(MediaContentType.AUDIO, "audio/wav", Set.of("wav")),
  OGG(MediaContentType.AUDIO, "audio/ogg", Set.of("ogg", "oga", "opus")),

  PDF(MediaContentType.DOCUMENT, "application/pdf", Set.of("pdf")),
  DOCX(
      MediaContentType.DOCUMENT,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      Set.of("docx")),
  CSV(MediaContentType.DOCUMENT, "text/csv", Set.of("csv")),
  MARKDOWN(MediaContentType.DOCUMENT, "text/markdown", Set.of("md", "markdown"));

  private static final long MB = 1_024L * 1_024;

  private static final Set<String> MACRO_EXTENSIONS =
      Set.of("docm", "dotm", "xlsm", "xltm", "xlam", "pptm", "potm", "ppam", "ppsm", "sldm");

  private final MediaContentType contentType;
  private final String mimeType;
  private final Set<String> extensions;

  AttachmentFormat(MediaContentType contentType, String mimeType, Set<String> extensions) {
    this.contentType = contentType;
    this.mimeType = mimeType;
    this.extensions = extensions;
  }

  public MediaContentType contentType() {
    return contentType;
  }

  public String mimeType() {
    return mimeType;
  }

  /** Per-family upload cap. */
  public long maxBytes() {
    return switch (contentType) {
      case IMAGE -> 25 * MB;
      case DOCUMENT -> 50 * MB;
      case AUDIO -> 100 * MB;
      case VIDEO -> 250 * MB;
      case OTHER -> 0;
    };
  }

  /**
   * Why a file of this name is refused, by its extension alone; nothing when it names an allowed
   * format, which {@link #forFilename} then gives.
   */
  public static Optional<AttachmentRefusal> refusalOfName(String filename) {
    var extension = extensionOf(filename);
    if (MACRO_EXTENSIONS.contains(extension)) {
      return Optional.of(AttachmentRefusal.MACRO_ENABLED);
    }
    if (extension.isEmpty()) {
      return Optional.of(AttachmentRefusal.NO_EXTENSION);
    }
    return forFilename(filename).isEmpty()
        ? Optional.of(AttachmentRefusal.UNSUPPORTED_TYPE)
        : Optional.empty();
  }

  /** Why a file of this format and size is refused; nothing when it is within its cap. */
  public Optional<AttachmentRefusal> refusalOfSize(long sizeBytes) {
    if (sizeBytes <= 0) {
      return Optional.of(AttachmentRefusal.EMPTY);
    }
    return sizeBytes > maxBytes() ? Optional.of(AttachmentRefusal.TOO_LARGE) : Optional.empty();
  }

  public static Optional<AttachmentFormat> forFilename(String filename) {
    var extension = extensionOf(filename);
    return Arrays.stream(values()).filter(f -> f.extensions.contains(extension)).findFirst();
  }

  /** The name's extension, lower-cased, without its dot; empty when it has none. */
  public static String extensionOf(String filename) {
    if (filename == null) return "";
    var dot = filename.lastIndexOf('.');
    return dot < 0 ? "" : filename.substring(dot + 1).toLowerCase(Locale.ROOT);
  }
}
