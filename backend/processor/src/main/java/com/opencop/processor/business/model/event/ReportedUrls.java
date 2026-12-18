// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.model.event;

import com.opencop.core.sdk.ports.gateway.mapping.ingress.UrlAttachment;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * The URLs one raw message's mapper reported to attach to its source's objects, in the order it
 * reported them.
 *
 * @param integrationId the integration of the mapper that reported them, which the source must
 *     still be bound to; null for a mapper of no integration, whose reports are not trusted
 */
public record ReportedUrls(UUID source, UUID integrationId, List<UrlAttachment> urls) {

  public ReportedUrls {
    Objects.requireNonNull(source, "source");
    urls = List.copyOf(Objects.requireNonNull(urls, "urls"));
  }
}
