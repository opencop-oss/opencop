// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.mapping.ingress;

import java.util.Objects;

/**
 * A URL an ingress mapper reports to attach to one of its objects, such as a video stream the
 * message points at. The host attaches it to the object of the source the message came from, once
 * per object and URL, and only when the URL is one it can attach.
 *
 * @param objectId the object the URL belongs to
 * @param url the URL to attach
 */
public record UrlAttachment(String objectId, String url) {

  public UrlAttachment {
    requireText(objectId, "objectId");
    requireText(url, "url");
  }

  private static void requireText(String value, String name) {
    Objects.requireNonNull(value, name);
    if (value.isBlank()) {
      throw new IllegalArgumentException(name + " is blank");
    }
  }
}
