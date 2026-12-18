// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.media;

import java.util.Locale;
import java.util.Set;

/**
 * How a browser should receive a media file.
 *
 * @param download send as an attachment rather than render in place
 * @param filename the download filename; ignored unless {@code download}
 * @param playback audio/video, whose URLs must outlive a full playback
 * @param contentType the MIME type the file is served as, whatever its uploader stored; null serves
 *     the stored one
 */
public record MediaDelivery(
    boolean download, String filename, boolean playback, String contentType) {

  private static final Set<String> DOWNLOADED_IMAGES = Set.of("image/svg+xml", "image/tiff");

  /**
   * Media and PDF render inline; other documents, SVG (which can carry script) and TIFF (which
   * browsers can't display) download.
   */
  public static MediaDelivery of(MediaRecord mediaRecord) {
    var contentType = mediaRecord.contentType();
    var mimeType = mediaRecord.mimeType();
    var playback = contentType == MediaContentType.VIDEO || contentType == MediaContentType.AUDIO;
    var rendersInline =
        (contentType == MediaContentType.IMAGE && !isDownloadedImage(mimeType))
            || playback
            || "application/pdf".equals(mimeType);
    return new MediaDelivery(!rendersInline, mediaRecord.originalFilename(), playback, mimeType);
  }

  /**
   * Whether an image of the MIME type downloads rather than renders in place: SVG can carry script,
   * and browsers can't display TIFF. Its case and parameters don't matter.
   */
  public static boolean isDownloadedImage(String mimeType) {
    if (mimeType == null) {
      return false;
    }
    var essence = mimeType.split(";", 2)[0].strip().toLowerCase(Locale.ROOT);
    return DOWNLOADED_IMAGES.contains(essence);
  }
}
