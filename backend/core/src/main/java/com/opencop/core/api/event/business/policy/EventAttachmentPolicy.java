// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.event.business.policy;

import com.opencop.core.api.general.technical.gateway.authorization.AuthorizationService;
import com.opencop.core.sdk.model.media.EventAttachmentLimit;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.gateway.media.EventAttachmentRepository;
import com.opencop.core.sdk.technical.security.OpenCopPrincipal;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class EventAttachmentPolicy {

  private static final String UPLOAD_ATTACHMENT_OPERATION = "upload attachment";
  private static final String DELETE_ATTACHMENT_OPERATION = "delete attachment";

  private final EventAuthorizationPolicy eventAuth;
  private final EventAttachmentRepository eventAttachmentRepository;
  private final AuthorizationService authz;
  private final int maxAttachmentsPerEvent;

  public EventAttachmentPolicy(
      EventAuthorizationPolicy eventAuth,
      EventAttachmentRepository eventAttachmentRepository,
      AuthorizationService authz,
      @Value(EventAttachmentLimit.MAX_PER_EVENT) int maxAttachmentsPerEvent) {
    this.eventAuth = eventAuth;
    this.eventAttachmentRepository = eventAttachmentRepository;
    this.authz = authz;
    this.maxAttachmentsPerEvent = maxAttachmentsPerEvent;
  }

  public void assertCanCreate(OpenCopPrincipal authentication, UUID sourceId, String objectId) {
    eventAuth.assertEditorForActiveResource(
        authentication, sourceId, objectId, UPLOAD_ATTACHMENT_OPERATION);
    if (eventAttachmentRepository.countAttachmentsByObjectId(sourceId, objectId)
        >= maxAttachmentsPerEvent) {
      throw new GlobalOpenCopException(
          "Event has reached the maximum of " + maxAttachmentsPerEvent + " attachments",
          HttpStatus.BAD_REQUEST);
    }
  }

  /**
   * Re-checks, for an upload started earlier, that the caller may still edit the event (it may have
   * been archived since) and that the attachment is on it. Never decides to discard anything.
   */
  public void assertCanCompleteUpload(
      OpenCopPrincipal authentication, UUID sourceId, String objectId, UUID attachmentId) {
    eventAuth.assertEditorForActiveResource(
        authentication, sourceId, objectId, UPLOAD_ATTACHMENT_OPERATION);
    if (!eventAttachmentRepository.exists(sourceId, objectId, attachmentId)) {
      throw new GlobalOpenCopException("Attachment not found", HttpStatus.NOT_FOUND);
    }
  }

  /**
   * Concurrent uploads can each pass the cap at start; this catches the event going over it. The
   * started uploads are already counted.
   */
  public void assertUploadsWithinCap(UUID sourceId, String objectId) {
    if (eventAttachmentRepository.countAttachmentsByObjectId(sourceId, objectId)
        > maxAttachmentsPerEvent) {
      throw new GlobalOpenCopException(
          "Event has reached the maximum of " + maxAttachmentsPerEvent + " attachments",
          HttpStatus.BAD_REQUEST);
    }
  }

  public void assertCanDelete(
      OpenCopPrincipal authentication, UUID sourceId, String objectId, UUID attachmentId) {
    eventAuth.assertEditorForActiveResource(
        authentication, sourceId, objectId, DELETE_ATTACHMENT_OPERATION);
    if (!eventAttachmentRepository.exists(sourceId, objectId, attachmentId)) {
      throw new GlobalOpenCopException("Attachment not found", HttpStatus.NOT_FOUND);
    }
  }

  public void assertCanList(OpenCopPrincipal authentication, UUID sourceId, String objectId) {
    eventAuth.assertMember(authentication, sourceId, objectId);
  }

  public void assertCanGet(
      OpenCopPrincipal authentication, UUID sourceId, String objectId, UUID attachmentId) {
    eventAuth.assertMember(authentication, sourceId, objectId);
    if (!eventAttachmentRepository.exists(sourceId, objectId, attachmentId)) {
      throw new GlobalOpenCopException("Attachment not found", HttpStatus.NOT_FOUND);
    }
  }

  public boolean canGet(
      OpenCopPrincipal authentication, UUID sourceId, String objectId, UUID attachmentId) {
    try {
      return eventAuth.canMember(authentication, sourceId, objectId)
          && eventAttachmentRepository.exists(sourceId, objectId, attachmentId);
    } catch (GlobalOpenCopException _) {
      return false;
    }
  }

  /**
   * Whether the caller, who {@link #assertCanDelete may change the event's attachments}, may remove
   * this one. One a user added is theirs to remove, or a global admin's. One no user owns, as a
   * file its source keeps or a link its integration attached, is the source's: whoever may change
   * the event's attachments may remove it.
   */
  public void assertCanRemoveAttachment(OpenCopPrincipal authentication, UUID ownerId) {
    if (ownerId == null || authz.isAdmin(authentication)) return;
    if (!ownerId.equals(authentication.internalUserId())) {
      throw new GlobalOpenCopException(
          "Only the attachment owner or an admin can delete this attachment", HttpStatus.FORBIDDEN);
    }
  }
}
