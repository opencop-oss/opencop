// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.media;

/** Where a media file is between its upload being requested and it being served. */
public enum MediaStatus {
  /** The record exists; its bytes are being sent straight to storage and aren't checked yet. */
  UPLOADING,
  /** Uploaded and checked, waiting on post-upload processing before it is served. */
  PROCESSING,
  /** Servable. */
  READY
}
