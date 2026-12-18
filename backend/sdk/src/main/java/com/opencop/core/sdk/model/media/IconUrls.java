// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.media;

import java.util.regex.Pattern;

/**
 * Where Core serves an imported archive's icons, and how a mapped feature's href points at one:
 * {@code opencop:url:/v1/icons/{mediaId}#WxH}. The URL names no owner, so whoever can read a layer
 * or source linked to the icon can read it, and {@code opencop:url:} tells the client Core stores
 * the image.
 */
public final class IconUrls {

  /** Core's path for an icon, which its icon endpoint maps. */
  public static final String PATH = "/v1/icons/";

  private static final String HREF_PREFIX = "opencop:url:" + PATH;

  /** Sets the image's size apart from the URL, as a fragment the client reads and never sends. */
  private static final String FRAGMENT = "#";

  private static final String SIZE_SEPARATOR = "x";

  /** The size a client draws an icon of unknown size at. */
  private static final String DEFAULT_SIZE = "64" + SIZE_SEPARATOR + "64";

  /** An href as {@link #of} writes it: an icon's id, and its size if given, and nothing else. */
  private static final Pattern SERVED =
      Pattern.compile(
          Pattern.quote(HREF_PREFIX)
              + "\\p{XDigit}{8}-\\p{XDigit}{4}-\\p{XDigit}{4}-\\p{XDigit}{4}-\\p{XDigit}{12}"
              + "(?:"
              + FRAGMENT
              + "\\d+"
              + SIZE_SEPARATOR
              + "\\d+)?");

  private IconUrls() {}

  /**
   * Whether the href points at an icon Core serves, exactly as {@link #of} writes one, so it names
   * no other path on Core however a browser resolves it.
   */
  public static boolean isServed(String href) {
    return href != null && SERVED.matcher(href).matches();
  }

  /** The href a feature points at the icon by, with the image's pixel size as its fragment. */
  public static String of(BundledIcon icon) {
    var size =
        icon.widthPx() != null && icon.heightPx() != null
            ? icon.widthPx() + SIZE_SEPARATOR + icon.heightPx()
            : DEFAULT_SIZE;
    return HREF_PREFIX + icon.mediaId() + FRAGMENT + size;
  }
}
