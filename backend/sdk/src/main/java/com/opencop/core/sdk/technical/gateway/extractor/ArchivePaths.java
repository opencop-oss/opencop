// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.extractor;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

public final class ArchivePaths {

  /**
   * Canonicalizes an archive entry path or a relative href. Returns null if the path is blank,
   * unsafe (escapes root via ..), or otherwise invalid.
   */
  public static String normalize(String raw) {
    if (raw == null) return null;

    String s = raw.replace('\\', '/').trim();
    while (s.startsWith("/")) s = s.substring(1);
    if (s.isBlank()) return null;

    String result;
    try {
      result = Path.of(s).normalize().toString().replace('\\', '/');
    } catch (InvalidPathException invalid) {
      return null;
    }
    if (result.isEmpty() || result.startsWith("..")) return null;

    return result;
  }

  /**
   * Resolves a relative href against the directory of a base entry path. For example, base
   * "sub/doc.kml" and href "../icons/marker.png" resolves to "icons/marker.png".
   */
  public static String resolve(String basePath, String href) {
    if (href == null) return null;

    String trimmed = href.trim();
    if (trimmed.isEmpty()) return null;

    // Absolute URIs / external refs are not archive-relative
    if (trimmed.startsWith("http://")
        || trimmed.startsWith("https://")
        || trimmed.startsWith("data:")) {
      return null;
    }

    // Find the directory of the base path
    String baseDir = "";
    if (basePath != null) {
      int lastSlash = basePath.lastIndexOf('/');
      if (lastSlash >= 0) {
        baseDir = basePath.substring(0, lastSlash + 1);
      }
    }

    return normalize(baseDir + trimmed);
  }

  /**
   * The archive paths an href may name, most likely first: relative to each of the archive's
   * documents, in their order, as a KML names its images relative to itself, then from the
   * archive's root; then the same for the href percent-decoded, as a URL is, for a path naming a
   * space or other character so.
   */
  public static List<String> candidates(List<String> documents, String href) {
    var candidates = new LinkedHashSet<String>();
    addCandidates(candidates, documents, href);
    percentDecoded(href).ifPresent(decoded -> addCandidates(candidates, documents, decoded));
    return List.copyOf(candidates);
  }

  private static void addCandidates(Set<String> candidates, List<String> documents, String href) {
    for (var document : documents) {
      var resolved = resolve(document, href);
      if (resolved != null) {
        candidates.add(resolved);
      }
    }
    var fromRoot = resolve(null, href);
    if (fromRoot != null) {
      candidates.add(fromRoot);
    }
  }

  /**
   * The href with its percent-escapes decoded, when it holds any that decode. A {@code +} stays a
   * {@code +}: only a form reads it as a space. What it decodes to is resolved as any href is, so
   * it cannot climb out of the archive.
   */
  private static Optional<String> percentDecoded(String href) {
    if (href == null || href.indexOf('%') < 0) {
      return Optional.empty();
    }
    try {
      return Optional.of(URLDecoder.decode(href.replace("+", "%2B"), StandardCharsets.UTF_8));
    } catch (IllegalArgumentException malformed) {
      return Optional.empty();
    }
  }

  private ArchivePaths() {}
}
