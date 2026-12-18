// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.integration.connection.media;

import com.opencop.core.sdk.model.media.AttachmentRefusal;
import java.util.Objects;

/** What became of a file a capability asked its connection's source to keep as media. */
public sealed interface KeptMedia {

  /**
   * The file is kept, or was already: attached by the SHA-256 of its content.
   *
   * @param sha256 the content's SHA-256, in lowercase hexadecimal
   */
  record Kept(String sha256) implements KeptMedia {

    public Kept {
      MediaAttachment.requireSha256(sha256);
    }
  }

  /** The upload rules refuse the file, for that reason; nothing is kept. */
  record Refused(AttachmentRefusal refusal) implements KeptMedia {

    public Refused {
      Objects.requireNonNull(refusal, "refusal");
    }
  }
}
