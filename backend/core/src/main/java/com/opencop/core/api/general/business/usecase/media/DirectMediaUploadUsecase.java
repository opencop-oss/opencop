// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.media;

import com.opencop.core.api.general.ports.gateway.media.MediaRepository;
import com.opencop.core.api.general.ports.usecase.media.DeleteMedia;
import com.opencop.core.api.general.ports.usecase.media.DirectMediaUpload;
import com.opencop.core.sdk.business.policy.media.AttachmentFormat;
import com.opencop.core.sdk.model.media.AttachmentRefusal;
import com.opencop.core.sdk.model.media.MediaAccess;
import com.opencop.core.sdk.model.media.MediaBlobKey;
import com.opencop.core.sdk.model.media.MediaContentType;
import com.opencop.core.sdk.model.media.MediaRecord;
import com.opencop.core.sdk.model.media.MediaStatus;
import com.opencop.core.sdk.model.media.MediaUsage;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import java.time.Clock;
import java.time.Duration;
import java.util.Locale;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Media the browser uploads straight to storage. Core accepts a file by its extension and declared
 * size and takes the browser's word that the upload finished; it never touches storage on
 * completion, so a misnamed or misdeclared file is stored as sent.
 */
public class DirectMediaUploadUsecase implements DirectMediaUpload {

  private static final Logger log = LoggerFactory.getLogger(DirectMediaUploadUsecase.class);

  /** Thumbnails are generated small by the browser. */
  static final int THUMBNAIL_MAX_BYTES = 1_024 * 1_024;

  private static final long MB = 1_024L * 1_024;

  private final MediaRepository mediaRepository;
  private final MediaStore mediaStore;
  private final DeleteMedia deleteMedia;
  private final TransactionTemplate transactionTemplate;
  private final Clock clock;

  public DirectMediaUploadUsecase(
      MediaRepository mediaRepository,
      MediaStore mediaStore,
      DeleteMedia deleteMedia,
      PlatformTransactionManager transactionManager,
      Clock clock) {
    this.mediaRepository = mediaRepository;
    this.mediaStore = mediaStore;
    this.deleteMedia = deleteMedia;
    this.transactionTemplate = new TransactionTemplate(transactionManager);
    this.clock = clock;
  }

  @Override
  public MediaRecord reserve(
      UUID userId,
      String originalFilename,
      long declaredSizeBytes,
      MediaAccess access,
      UUID thumbnailOf,
      MediaUsage usage) {
    var format = requireFormat(originalFilename, declaredSizeBytes);
    if (thumbnailOf != null) {
      requireThumbnail(format, declaredSizeBytes);
      requireThumbnailParent(thumbnailOf);
    }

    var mediaId = UUID.randomUUID();
    return mediaRepository.save(
        new MediaRecord(
            mediaId,
            MediaBlobKey.generate(mediaId, originalFilename),
            originalFilename,
            format.contentType(),
            declaredSizeBytes,
            access,
            userId,
            userId,
            clock.instant(),
            format.mimeType(),
            null,
            thumbnailOf,
            usage,
            MediaStatus.UPLOADING));
  }

  @Override
  public String uploadUrl(MediaRecord reserved) {
    return mediaStore.signUpload(reserved.blobKey());
  }

  @Override
  public MediaRecord requireOwnUpload(UUID mediaId, UUID uploaderId) {
    var upload =
        mediaRepository
            .findById(mediaId)
            .orElseThrow(
                () ->
                    new GlobalOpenCopException(
                        "Media not found: " + mediaId, HttpStatus.NOT_FOUND));
    // A file its source keeps was uploaded by no one, so no caller completes it.
    if (!isUploader(upload, uploaderId)) {
      throw new GlobalOpenCopException(
          "Only the uploader can complete this upload", HttpStatus.FORBIDDEN);
    }
    return upload;
  }

  @Override
  public boolean discardPending(UUID mediaId, UUID uploaderId) {
    return Boolean.TRUE.equals(
        transactionTemplate.execute(
            status -> {
              var pending =
                  mediaRepository
                      .findByIdForUpdate(mediaId)
                      .filter(m -> isUploader(m, uploaderId))
                      .filter(m -> m.status() == MediaStatus.UPLOADING);
              if (pending.isEmpty()) return false;
              deleteMedia.delete(mediaId);
              return true;
            }));
  }

  /** Whether the caller uploaded it: a file no user uploaded is no caller's, an unknown one's. */
  private static boolean isUploader(MediaRecord media, UUID uploaderId) {
    return uploaderId != null && uploaderId.equals(media.creatorId());
  }

  @Override
  public MediaRecord complete(UUID mediaId, UUID uploaderId) {
    var uploaded = requireOwnUpload(mediaId, uploaderId);
    if (uploaded.status() == MediaStatus.READY) {
      return uploaded;
    }
    mediaRepository.markReady(mediaId);
    for (var thumbnail : mediaRepository.findThumbnailsOf(mediaId)) {
      if (thumbnail.status() != MediaStatus.READY) mediaRepository.markReady(thumbnail.id());
    }
    log.info("Media upload completed: id={}, userId={}", mediaId, uploaderId);
    return new MediaRecord(
        uploaded.id(),
        uploaded.blobKey(),
        uploaded.originalFilename(),
        uploaded.contentType(),
        uploaded.sizeBytes(),
        uploaded.access(),
        uploaded.creatorId(),
        uploaded.ownerId(),
        uploaded.createdAt(),
        uploaded.mimeType(),
        uploaded.attributes(),
        uploaded.thumbnailOf(),
        uploaded.usage(),
        MediaStatus.READY);
  }

  @Override
  public int deleteAbandoned(Duration olderThan, int limit) {
    var abandoned = mediaRepository.findUploadingBefore(clock.instant().minus(olderThan), limit);
    var deleted = 0;
    for (var upload : abandoned) {
      try {
        deleteMedia.delete(upload.id());
        deleted++;
      } catch (GlobalOpenCopException e) {
        // Already gone with its original, which is deleted first.
        if (e.getHttpStatus() != HttpStatus.NOT_FOUND) logSkipped(upload, e);
      } catch (RuntimeException e) {
        // One bad row must not stop the rest of the batch.
        logSkipped(upload, e);
      }
    }
    return deleted;
  }

  private static void logSkipped(MediaRecord upload, RuntimeException e) {
    log.warn("Abandoned upload not deleted: id={}: {}", upload.id(), e.getMessage());
  }

  /**
   * The format the upload rules accept the file as.
   *
   * @throws GlobalOpenCopException 400 when its extension isn't allowed, or its size is outside its
   *     format's cap
   */
  private static AttachmentFormat requireFormat(String filename, long sizeBytes) {
    AttachmentFormat.refusalOfName(filename)
        .ifPresent(
            refusal -> {
              throw rejected(nameRefused(refusal, filename));
            });
    var format = AttachmentFormat.forFilename(filename).orElseThrow();
    format
        .refusalOfSize(sizeBytes)
        .ifPresent(
            refusal -> {
              throw rejected(sizeRefused(refusal, format));
            });
    return format;
  }

  private static String nameRefused(AttachmentRefusal refusal, String filename) {
    return switch (refusal) {
      case MACRO_ENABLED -> "Macro-enabled Office files aren't allowed";
      case NO_EXTENSION -> "File has no extension, so its type can't be checked";
      default -> "Unsupported file type: ." + AttachmentFormat.extensionOf(filename);
    };
  }

  private static String sizeRefused(AttachmentRefusal refusal, AttachmentFormat format) {
    if (refusal == AttachmentRefusal.EMPTY) {
      return "File is empty";
    }
    return "File is too large: "
        + format.contentType().name().toLowerCase(Locale.ROOT)
        + " files can be at most "
        + format.maxBytes() / MB
        + " MB";
  }

  private static void requireThumbnail(AttachmentFormat format, long sizeBytes) {
    if (format.contentType() != MediaContentType.IMAGE || format == AttachmentFormat.SVG) {
      throw rejected("Thumbnails must be PNG, JPEG or WebP images");
    }
    if (sizeBytes > THUMBNAIL_MAX_BYTES) {
      throw rejected("Thumbnails can be at most 1 MB");
    }
  }

  /** Rejects thumbnail-of-thumbnail chains, locking the parent row until the insert. */
  private void requireThumbnailParent(UUID thumbnailOf) {
    var parent =
        mediaRepository
            .findByIdForUpdate(thumbnailOf)
            .orElseThrow(() -> rejected("Thumbnail parent not found: " + thumbnailOf));
    if (parent.thumbnailOf() != null) {
      throw rejected("Cannot create thumbnail of a thumbnail");
    }
  }

  private static GlobalOpenCopException rejected(String message) {
    return new GlobalOpenCopException(message, HttpStatus.BAD_REQUEST);
  }
}
