// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

/** How a log line quotes text it did not write, as a mapper's or an exception's message. */
final class LogText {

  private LogText() {}

  /** The text on one line, cut short past that many characters. */
  static String summarized(String value, int maxLength) {
    if (value == null || value.isBlank()) {
      return "(no message)";
    }
    String normalized = value.replaceAll("\\s+", " ").trim();
    if (normalized.length() <= maxLength) {
      return normalized;
    }
    return normalized.substring(0, maxLength - 3) + "...";
  }
}
