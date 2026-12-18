// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.event.technical.endpoint;

import com.opencop.core.api.event.business.policy.EventAttachmentPolicy;
import com.opencop.core.api.event.ports.business.usecase.attachment.CreateEventAttachment;
import com.opencop.core.api.event.ports.business.usecase.attachment.CreateEventAttachmentCommand;
import com.opencop.core.api.event.ports.business.usecase.attachment.CreateEventAttachmentCommand.UrlPayload;
import com.opencop.core.api.event.ports.business.usecase.attachment.EventAttachmentType;
import com.opencop.core.api.general.ports.usecase.media.AttachmentView;
import com.opencop.core.sdk.model.media.StreamKind;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.technical.security.OpenCopPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
public final class EventAttachmentCreateRegistry {

  record RegisterUrlRequest(String url, String streamKind) {}

  private final List<CreateEventAttachment> usecases;
  private final EventAttachmentPolicy attachmentPolicy;
  private final ObjectMapper objectMapper;

  EventAttachmentCreateRegistry(
      List<CreateEventAttachment> usecases,
      EventAttachmentPolicy attachmentPolicy,
      ObjectMapper objectMapper) {
    this.usecases = List.copyOf(usecases);
    this.attachmentPolicy = attachmentPolicy;
    this.objectMapper = objectMapper;
  }

  AttachmentView create(
      OpenCopPrincipal authentication, UUID sourceId, String objectId, HttpServletRequest request)
      throws IOException {
    var contentType = parseContentType(request);
    var attachmentType = attachmentType(contentType);
    var command =
        new CreateEventAttachmentCommand(
            authentication, sourceId, objectId, payload(attachmentType, request));
    var usecase =
        usecases.stream()
            .filter(candidate -> candidate.supports(contentType, attachmentType, command))
            .findFirst()
            .orElseThrow(
                () ->
                    new GlobalOpenCopException(
                        "Unsupported attachment content type: " + contentType,
                        HttpStatus.UNSUPPORTED_MEDIA_TYPE));

    attachmentPolicy.assertCanCreate(authentication, sourceId, objectId);

    return usecase.create(command);
  }

  private static MediaType parseContentType(HttpServletRequest request) {
    var value = request.getContentType();
    if (value == null || value.isBlank()) {
      throw new GlobalOpenCopException("Missing Content-Type header", HttpStatus.BAD_REQUEST);
    }
    try {
      return MediaType.parseMediaType(value);
    } catch (IllegalArgumentException e) {
      throw new GlobalOpenCopException("Invalid Content-Type header", HttpStatus.BAD_REQUEST);
    }
  }

  /** Files aren't sent here; the browser uploads them straight to storage (see uploads). */
  private static EventAttachmentType attachmentType(MediaType contentType) {
    if (MediaType.APPLICATION_JSON.isCompatibleWith(contentType)) {
      return EventAttachmentType.URL;
    }
    throw new GlobalOpenCopException(
        "Unsupported attachment content type: " + contentType, HttpStatus.UNSUPPORTED_MEDIA_TYPE);
  }

  private CreateEventAttachmentCommand.Payload payload(
      EventAttachmentType attachmentType, HttpServletRequest request) throws IOException {
    return switch (attachmentType) {
      case URL -> urlPayload(request);
    };
  }

  private UrlPayload urlPayload(HttpServletRequest request) throws IOException {
    var body = objectMapper.readValue(request.getInputStream(), RegisterUrlRequest.class);
    if (body.url() == null || body.url().isBlank()) {
      throw new GlobalOpenCopException("url must not be blank", HttpStatus.BAD_REQUEST);
    }
    return new UrlPayload(body.url(), parseStreamKind(body.streamKind()));
  }

  /** Read as a string so an unknown value is a 400 rather than a Jackson deserialization 500. */
  private static StreamKind parseStreamKind(String raw) {
    if (raw == null || raw.isBlank()) {
      return null;
    }
    try {
      return StreamKind.valueOf(raw.trim().toUpperCase(Locale.ROOT));
    } catch (IllegalArgumentException _) {
      throw new GlobalOpenCopException(
          "Unknown streamKind '"
              + sanitizeForMessage(raw)
              + "'. Allowed: "
              + Arrays.stream(StreamKind.values())
                  .map(Enum::name)
                  .collect(Collectors.joining(", ")),
          HttpStatus.BAD_REQUEST);
    }
  }

  private static String sanitizeForMessage(String raw) {
    var bounded = raw.length() > 64 ? raw.substring(0, 64) + "..." : raw;
    return bounded.replaceAll("\\p{Cntrl}", "?");
  }
}
