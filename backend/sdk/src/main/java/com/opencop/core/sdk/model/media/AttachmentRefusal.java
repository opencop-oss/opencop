// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.media;

/**
 * Why the upload rules refuse a file as an event attachment. Stored by name where a refusal is
 * recorded: names are only ever added, never renamed or removed.
 */
public enum AttachmentRefusal {
  /** Its extension names no format the rules allow. */
  UNSUPPORTED_TYPE,
  /** A macro-enabled Office file, which the rules never allow. */
  MACRO_ENABLED,
  /** Its name has no extension, so its type cannot be told. */
  NO_EXTENSION,
  /** It holds no bytes. */
  EMPTY,
  /** It is larger than its format's family may be. */
  TOO_LARGE
}
