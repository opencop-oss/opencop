// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.ports.usecase.media;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.opencop.core.sdk.model.media.MediaRecord;
import java.util.List;

/** The stored media answers as {@code record} in JSON, the name clients read. */
public record MediaView(
    @JsonProperty(AttachmentView.WIRE_NAME) MediaRecord mediaRecord,
    String url,
    List<ThumbnailRef> thumbnails) {}
