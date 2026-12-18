// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.HashSet;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Decides whether a video URL carried by an event may be attached automatically, and normalises it.
 * Only URLs a browser or the MediaMTX converter can actually use are accepted: plain {@code
 * http://} is blocked as mixed content, and anything the converter's adapter would refuse would
 * attach a stream that can never play.
 *
 * <p>These are the same rules core applies when an operator registers a URL ({@code
 * StreamTransportPolicy}) and the MediaMTX adapter enforces when it pulls one
 */
final class AutoAttachableUrl {

  private static final int MAX_LENGTH = 2048;
  private static final int MIN_PORT = 1;
  private static final int MAX_PORT = 65535;

  private static final Pattern SRT_STREAMID = Pattern.compile("[A-Za-z0-9._~-]{1,128}");
  private static final Pattern SRT_LATENCY = Pattern.compile("[0-9]{1,6}");

  private AutoAttachableUrl() {}

  /** The URL with a lowercase scheme, or empty when it must not be attached. */
  static Optional<URI> parse(String url) {
    if (url == null || url.length() > MAX_LENGTH) return Optional.empty();
    try {
      var uri = new URI(url);
      if (uri.getScheme() == null || uri.getHost() == null || uri.getRawUserInfo() != null) {
        return Optional.empty();
      }
      var scheme = uri.getScheme().toLowerCase(Locale.ROOT);
      var allowed =
          switch (scheme) {
            case "https" -> true;
            case "rtsp", "rtsps" -> uri.getRawQuery() == null && uri.getRawFragment() == null;
            case "srt" -> uri.getRawFragment() == null && isValidSrt(uri);
            default -> false;
          };
      // Stored with a lowercase scheme: the stream resolvers and the converter match it literally.
      return allowed
          ? Optional.of(new URI(scheme + url.substring(scheme.length())))
          : Optional.empty();
    } catch (URISyntaxException e) {
      return Optional.empty();
    }
  }

  private static boolean isValidSrt(URI uri) {
    if (uri.getPort() < MIN_PORT || uri.getPort() > MAX_PORT) return false;
    var query = uri.getRawQuery();
    if (query == null) return true;
    var seen = new HashSet<String>();
    for (var pair : query.split("&", -1)) {
      var separator = pair.indexOf('=');
      if (separator <= 0) return false;
      var key = pair.substring(0, separator);
      var value = pair.substring(separator + 1);
      var valid =
          switch (key) {
            case "streamid" -> SRT_STREAMID.matcher(value).matches();
            case "latency" -> SRT_LATENCY.matcher(value).matches();
            default -> false;
          };
      if (!valid || !seen.add(key)) return false;
    }
    return true;
  }
}
