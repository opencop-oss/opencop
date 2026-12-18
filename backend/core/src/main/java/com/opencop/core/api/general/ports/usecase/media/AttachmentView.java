// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.usecase.media;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import com.opencop.core.sdk.model.media.MediaRecord;
import com.opencop.core.sdk.model.media.MediaUrlRecord;
import java.util.List;

@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, property = "kind")
@JsonSubTypes({
  @JsonSubTypes.Type(value = AttachmentView.File.class, name = "FILE"),
  @JsonSubTypes.Type(value = AttachmentView.Url.class, name = "URL")
})
public sealed interface AttachmentView permits AttachmentView.File, AttachmentView.Url {

  /** The JSON name of the stored media or URL an attachment view carries. */
  String WIRE_NAME = "record";

  /** Answered as {@code record} in JSON, the name clients read. */
  record File(
      @JsonProperty(WIRE_NAME) MediaRecord mediaRecord, String url, List<ThumbnailRef> thumbnails)
      implements AttachmentView {}

  /** Answered as {@code record} in JSON, the name clients read. */
  record Url(@JsonProperty(WIRE_NAME) MediaUrlRecord mediaUrlRecord) implements AttachmentView {}
}
