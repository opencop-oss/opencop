// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.media;

/**
 * How many attachments one event holds, whoever attaches them: an operator through Core, or a
 * capability through the processor.
 */
public final class EventAttachmentLimit {

  /** The property setting it, with its default, as a placeholder Spring resolves. */
  public static final String MAX_PER_EVENT = "${opencop.media.max-attachments-per-event:20}";

  private EventAttachmentLimit() {}
}
