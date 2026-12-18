// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.event.business.usecase.attachment;

import com.opencop.core.api.event.business.policy.EventAttachmentPolicy;
import com.opencop.core.api.event.ports.business.usecase.attachment.CompleteEventAttachmentUploadCommand;
import com.opencop.core.api.event.ports.business.usecase.attachment.EventAttachmentUpload;
import com.opencop.core.api.event.ports.business.usecase.attachment.EventAttachmentUpload.ThumbnailUpload;
import com.opencop.core.api.event.ports.business.usecase.attachment.StartEventAttachmentUploadCommand;
import com.opencop.core.api.event.ports.business.usecase.attachment.StartEventAttachmentUploadCommand.PlannedFile;
import com.opencop.core.api.event.ports.business.usecase.attachment.UploadEventAttachment;
import com.opencop.core.api.general.ports.usecase.media.AttachmentView;
import com.opencop.core.api.general.ports.usecase.media.DirectMediaUpload;
import com.opencop.core.api.general.ports.usecase.media.MediaNotFoundException;
import com.opencop.core.api.general.ports.usecase.media.RetrieveMedia;
import com.opencop.core.sdk.model.media.MediaAccess;
import com.opencop.core.sdk.model.media.MediaRecord;
import com.opencop.core.sdk.model.media.MediaStatus;
import com.opencop.core.sdk.model.media.MediaUsage;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.gateway.media.EventAttachmentRepository;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Component
public class UploadFileEventAttachmentUsecase implements UploadEventAttachment {

  private static final Logger log = LoggerFactory.getLogger(UploadFileEventAttachmentUsecase.class);

  private final DirectMediaUpload directMediaUpload;
  private final RetrieveMedia retrieveMedia;
  private final EventAttachmentRepository eventAttachmentRepository;
  private final EventAttachmentPolicy attachmentPolicy;
  private final TransactionTemplate transactionTemplate;

  public UploadFileEventAttachmentUsecase(
      DirectMediaUpload directMediaUpload,
      RetrieveMedia retrieveMedia,
      EventAttachmentRepository eventAttachmentRepository,
      EventAttachmentPolicy attachmentPolicy,
      PlatformTransactionManager transactionManager) {
    this.directMediaUpload = directMediaUpload;
    this.retrieveMedia = retrieveMedia;
    this.eventAttachmentRepository = eventAttachmentRepository;
    this.attachmentPolicy = attachmentPolicy;
    this.transactionTemplate = new TransactionTemplate(transactionManager);
  }

  private record Reserved(MediaRecord original, MediaRecord thumbnail) {}

  @Override
  public EventAttachmentUpload start(StartEventAttachmentUploadCommand command) {
    attachmentPolicy.assertCanCreate(
        command.authentication(), command.sourceId(), command.objectId());

    var reserved =
        transactionTemplate.execute(
            status -> {
              var original = reserve(command, command.original(), null);
              var thumbnail =
                  command.thumbnail() == null
                      ? null
                      : reserve(command, command.thumbnail(), original.id());
              eventAttachmentRepository.save(command.sourceId(), command.objectId(), original.id());
              return new Reserved(original, thumbnail);
            });

    log.info(
        "Attachment upload started: objectId={}, mediaId={}, userId={}",
        command.objectId(),
        reserved.original().id(),
        command.userId());
    var thumbnail = reserved.thumbnail();
    return new EventAttachmentUpload(
        reserved.original().id(),
        directMediaUpload.uploadUrl(reserved.original()),
        reserved.original().mimeType(),
        thumbnail == null
            ? null
            : new ThumbnailUpload(
                thumbnail.id(), directMediaUpload.uploadUrl(thumbnail), thumbnail.mimeType()));
  }

  /**
   * Checks run least destructive first: permissions and ownership never delete anything, an
   * already-ready file is returned as it is, and only the caller's own still-pending upload is
   * discarded when the event turns out to be over its cap.
   */
  @Override
  public AttachmentView complete(CompleteEventAttachmentUploadCommand command) {
    attachmentPolicy.assertCanCompleteUpload(
        command.authentication(), command.sourceId(), command.objectId(), command.attachmentId());
    var upload = directMediaUpload.requireOwnUpload(command.attachmentId(), command.userId());

    if (upload.status() != MediaStatus.READY) {
      try {
        attachmentPolicy.assertUploadsWithinCap(command.sourceId(), command.objectId());
      } catch (GlobalOpenCopException e) {
        discard(command);
        throw e;
      }
      directMediaUpload.complete(command.attachmentId(), command.userId());
      log.info(
          "Attachment upload completed: objectId={}, mediaId={}, userId={}",
          command.objectId(),
          command.attachmentId(),
          command.userId());
    }

    try {
      var view = retrieveMedia.getWithoutAccessCheck(command.attachmentId());
      return new AttachmentView.File(view.mediaRecord(), view.url(), view.thumbnails());
    } catch (MediaNotFoundException e) {
      throw new IllegalStateException(
          "Completed media could not be retrieved: " + command.attachmentId(), e);
    }
  }

  private MediaRecord reserve(
      StartEventAttachmentUploadCommand command, PlannedFile file, UUID thumbnailOf) {
    return directMediaUpload.reserve(
        command.userId(),
        file.filename(),
        file.sizeBytes(),
        MediaAccess.SCOPED,
        thumbnailOf,
        MediaUsage.EVENT_DETAIL);
  }

  private void discard(CompleteEventAttachmentUploadCommand command) {
    try {
      if (directMediaUpload.discardPending(command.attachmentId(), command.userId())) {
        log.info(
            "Attachment upload rejected over the cap: objectId={}, mediaId={}, userId={}",
            command.objectId(),
            command.attachmentId(),
            command.userId());
      }
    } catch (RuntimeException e) {
      // The abandoned-upload cleanup retries; the caller still needs the rejection reason.
      log.warn(
          "Rejected attachment upload not deleted: mediaId={}: {}",
          command.attachmentId(),
          e.getMessage());
    }
  }
}
