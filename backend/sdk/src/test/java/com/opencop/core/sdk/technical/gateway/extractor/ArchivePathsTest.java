// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.extractor;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class ArchivePathsTest {

  @ParameterizedTest
  @CsvSource(
      textBlock =
          """
      # Clean paths — pass through
      icons/marker.png,          icons/marker.png
      files/UPPERCASE-MARKER.GIF, files/UPPERCASE-MARKER.GIF
      doc.kml,                   doc.kml

      # Leading slash stripped
      /icons/marker.png,         icons/marker.png

      # Dot-slash stripped
      ./icons/marker.png,        icons/marker.png

      # Double slashes collapsed
      icons//marker.png,         icons/marker.png

      # Backslashes converted
      icons\\marker.png,         icons/marker.png

      # Parent traversal (valid — within archive)
      sub/../icons/marker.png,   icons/marker.png
      a/b/../../icons/marker.png, icons/marker.png

      # Double dots in filenames (NOT traversal)
      icon..png,                 icon..png
      v1..final/marker.png,      v1..final/marker.png
      """)
  void normalize_handles_common_cases(String input, String expected) {
    assertEquals(expected, ArchivePaths.normalize(input));
  }

  @Test
  void normalize_rejects_root_escape() {
    assertNull(ArchivePaths.normalize("../escape.png"));
    assertNull(ArchivePaths.normalize("../../etc/passwd"));
    assertNull(ArchivePaths.normalize("a/../../escape.png"));
  }

  @Test
  void normalize_rejects_blank_and_null() {
    assertNull(ArchivePaths.normalize(null));
    assertNull(ArchivePaths.normalize(""));
    assertNull(ArchivePaths.normalize("   "));
    assertNull(ArchivePaths.normalize("/"));
  }

  @Test
  void resolve_relative_to_root_kml() {
    assertEquals("icons/marker.png", ArchivePaths.resolve("doc.kml", "icons/marker.png"));
    assertEquals("icons/marker.png", ArchivePaths.resolve("doc.kml", "./icons/marker.png"));
  }

  @Test
  void resolve_relative_to_nested_kml() {
    // KML at sub/doc.kml, href ../icons/marker.png → icons/marker.png
    assertEquals("icons/marker.png", ArchivePaths.resolve("sub/doc.kml", "../icons/marker.png"));
    // KML at sub/doc.kml, href icons/marker.png → sub/icons/marker.png
    assertEquals("sub/icons/marker.png", ArchivePaths.resolve("sub/doc.kml", "icons/marker.png"));
  }

  @Test
  void resolve_returns_null_for_external_urls() {
    assertNull(ArchivePaths.resolve("doc.kml", "https://example.com/icon.png"));
    assertNull(ArchivePaths.resolve("doc.kml", "http://example.com/icon.png"));
    assertNull(ArchivePaths.resolve("doc.kml", "data:image/png;base64,abc"));
  }

  @Test
  void resolve_returns_null_for_root_escape() {
    assertNull(ArchivePaths.resolve("doc.kml", "../../etc/passwd"));
  }

  /** Relative to each document first, as a KML names its images, then from the archive's root. */
  @Test
  void candidates_try_each_document_then_the_root() {
    assertEquals(
        List.of("sub/a.png", "other/a.png", "a.png"),
        ArchivePaths.candidates(List.of("sub/doc.kml", "other/readme.txt"), "a.png"));
  }

  @Test
  void candidates_from_a_root_document_name_one_path() {
    assertEquals(
        List.of("icons/a.png"), ArchivePaths.candidates(List.of("doc.kml"), "./icons//a.png"));
  }

  @Test
  void candidates_leave_out_what_escapes_the_archive_or_cannot_be_a_path() {
    assertEquals(List.of("a.png"), ArchivePaths.candidates(List.of("sub/doc.kml"), "../a.png"));
    assertEquals(List.of(), ArchivePaths.candidates(List.of("doc.kml"), "../../a.png"));
    assertEquals(List.of(), ArchivePaths.candidates(List.of("doc.kml"), "a\u0000.png"));
    assertEquals(List.of(), ArchivePaths.candidates(List.of(), "https://example.com/a.png"));
  }

  /** A KML's href is a URL: a path naming a space names it {@code %20}, tried after as written. */
  @Test
  void candidates_then_try_the_href_percent_decoded() {
    assertEquals(
        List.of("sub/my%20icon.png", "my%20icon.png", "sub/my icon.png", "my icon.png"),
        ArchivePaths.candidates(List.of("sub/doc.kml"), "my%20icon.png"));
    assertEquals(
        List.of("a+b%20c.png", "a+b c.png"), ArchivePaths.candidates(List.of(), "a+b%20c.png"));
    assertEquals(List.of("a%zz.png"), ArchivePaths.candidates(List.of(), "a%zz.png"));
  }

  /** Decoded, an href is resolved as any is: it cannot climb out of the archive. */
  @Test
  void candidates_decoded_never_escape_the_archive() {
    assertEquals(
        List.of("%2e%2e/a.png"), ArchivePaths.candidates(List.of("doc.kml"), "%2e%2e/a.png"));
    assertEquals(List.of("a%00.png"), ArchivePaths.candidates(List.of(), "a%00.png"));
  }
}
