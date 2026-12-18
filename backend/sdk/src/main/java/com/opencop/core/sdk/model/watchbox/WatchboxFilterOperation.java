// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.watchbox;

/**
 * FE-visible Watchbox filter operation. The enum constant name is the JSON wire value; keep
 * released names stable and add new constants for new operations.
 *
 * <p>EXISTS matches a present non-null property. EQUALS matches a string property against one
 * value. IN matches a string property against any configured value. SUBSTRING_IN matches a string
 * property's 0-based substring window against any configured value. MATCHES_MASK matches a string
 * property against any configured mask, where {@code ?} matches any character and trailing {@code
 * ?}s are optional.
 *
 * <p>With {@code caseInsensitive}, Java and the web client guarantee the same MATCHES_MASK result
 * for ASCII masks applied to ASCII input. Outside ASCII, case folding can change a string's length,
 * so the two may differ.
 */
public enum WatchboxFilterOperation {
  EXISTS,
  EQUALS,
  IN,
  SUBSTRING_IN,
  MATCHES_MASK
}
