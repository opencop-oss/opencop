// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.business.usecase.media;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.core.api.general.ports.gateway.media.MediaRepository;
import com.opencop.core.api.general.ports.usecase.media.DeleteMedia;
import com.opencop.core.sdk.model.media.MediaAccess;
import com.opencop.core.sdk.model.media.MediaContentType;
import com.opencop.core.sdk.model.media.MediaRecord;
import com.opencop.core.sdk.model.media.MediaStatus;
import com.opencop.core.sdk.model.media.MediaUsage;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.PlatformTransactionManager;

class DirectMediaUploadUsecaseTest {

  private static final UUID USER_ID = UUID.randomUUID();
  private static final Instant NOW = Instant.parse("2026-11-12T10:00:00Z");

  private final MediaRepository repository = mock(MediaRepository.class);
  private final MediaStore store = mock(MediaStore.class);
  private final DeleteMedia deleteMedia = mock(DeleteMedia.class);
  private DirectMediaUploadUsecase usecase;

  @BeforeEach
  void setUp() {
    usecase =
        new DirectMediaUploadUsecase(
            repository,
            store,
            deleteMedia,
            mock(PlatformTransactionManager.class),
            Clock.fixed(NOW, ZoneOffset.UTC));
    when(repository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
  }

  @Test
  void reserve_savesAnUploadingRecordTypedByItsExtension() {
    var reserved =
        usecase.reserve(
            USER_ID, "Brief.PDF", 1_000, MediaAccess.SCOPED, null, MediaUsage.EVENT_DETAIL);

    assertEquals(MediaStatus.UPLOADING, reserved.status());
    assertEquals(MediaContentType.DOCUMENT, reserved.contentType());
    assertEquals("application/pdf", reserved.mimeType());
    assertEquals(1_000, reserved.sizeBytes());
    assertEquals(NOW, reserved.createdAt());
    verify(repository).save(reserved);
  }

  @Test
  void reserve_rejectsAFileOverItsCap() {
    var ex =
        assertThrows(
            GlobalOpenCopException.class,
            () ->
                usecase.reserve(
                    USER_ID,
                    "clip.mp4",
                    250L * 1_024 * 1_024 + 1,
                    MediaAccess.SCOPED,
                    null,
                    MediaUsage.EVENT_DETAIL));

    assertEquals(HttpStatus.BAD_REQUEST, ex.getHttpStatus());
    verify(repository, never()).save(any());
  }

  /** The upload rules' refusals answer a user with 400 and say why, as before they moved. */
  @ParameterizedTest
  @CsvSource(
      delimiter = '|',
      value = {
        "macro.docm | 10 | Macro-enabled Office files aren't allowed",
        "script.exe | 10 | Unsupported file type: .exe",
        "no-extension | 10 | File has no extension, so its type can't be checked",
        "photo.png | 0 | File is empty",
        "photo.png | 26214401 | File is too large: image files can be at most 25 MB"
      })
  void reserve_rejectsAFileTheUploadRulesRefuseWithTheirReason(
      String filename, long sizeBytes, String message) {
    var ex =
        assertThrows(
            GlobalOpenCopException.class,
            () ->
                usecase.reserve(
                    USER_ID,
                    filename,
                    sizeBytes,
                    MediaAccess.SCOPED,
                    null,
                    MediaUsage.EVENT_DETAIL));

    assertEquals(HttpStatus.BAD_REQUEST, ex.getHttpStatus());
    assertEquals(message, ex.getMessage());
    verify(repository, never()).save(any());
  }

  @Test
  void reserve_rejectsAThumbnailThatIsntARasterImage() {
    var parentId = UUID.randomUUID();

    var ex =
        assertThrows(
            GlobalOpenCopException.class,
            () ->
                usecase.reserve(
                    USER_ID, "t.svg", 10, MediaAccess.SCOPED, parentId, MediaUsage.EVENT_DETAIL));

    assertEquals(HttpStatus.BAD_REQUEST, ex.getHttpStatus());
    verify(repository, never()).save(any());
  }

  @Test
  void complete_byAnotherUser_isForbidden() {
    var upload = uploading(null);

    var ex =
        assertThrows(
            GlobalOpenCopException.class, () -> usecase.complete(upload.id(), UUID.randomUUID()));

    assertEquals(HttpStatus.FORBIDDEN, ex.getHttpStatus());
    verify(repository, never()).markReady(any());
  }

  /** A file its source keeps was uploaded by no one: no caller completes it. */
  @Test
  void complete_aFileNoUserUploaded_isForbidden() {
    var kept = keptBySource(uploading(null));

    var ex = assertThrows(GlobalOpenCopException.class, () -> usecase.complete(kept.id(), USER_ID));

    assertEquals(HttpStatus.FORBIDDEN, ex.getHttpStatus());
    verify(repository, never()).markReady(any());
  }

  @Test
  void complete_marksTheFileAndItsThumbnailsReady_withoutTouchingStorage() {
    var original = uploading(null);
    var thumbnail = uploading(original.id());
    when(repository.findThumbnailsOf(original.id())).thenReturn(List.of(thumbnail));

    var ready = usecase.complete(original.id(), USER_ID);

    assertEquals(MediaStatus.READY, ready.status());
    verify(repository).markReady(original.id());
    verify(repository).markReady(thumbnail.id());
    verifyNoInteractions(store);
  }

  @Test
  void discardPending_deletesTheCallersOwnPendingUpload() {
    var upload = uploading(null);
    when(repository.findByIdForUpdate(upload.id())).thenReturn(Optional.of(upload));

    assertTrue(usecase.discardPending(upload.id(), USER_ID));
    verify(deleteMedia).delete(upload.id());
  }

  @Test
  void discardPending_leavesAnotherUsersOrAReadyUploadAlone() {
    var upload = uploading(null);
    when(repository.findByIdForUpdate(upload.id())).thenReturn(Optional.of(upload));
    var ready = withStatus(uploading(null), MediaStatus.READY);
    when(repository.findByIdForUpdate(ready.id())).thenReturn(Optional.of(ready));

    assertFalse(usecase.discardPending(upload.id(), UUID.randomUUID()));
    assertFalse(usecase.discardPending(ready.id(), USER_ID));
    verify(deleteMedia, never()).delete(any());
  }

  @Test
  void discardPending_leavesAFileNoUserUploadedAlone() {
    var kept = keptBySource(uploading(null));
    when(repository.findByIdForUpdate(kept.id())).thenReturn(Optional.of(kept));

    assertFalse(usecase.discardPending(kept.id(), USER_ID));
    verify(deleteMedia, never()).delete(any());
  }

  @Test
  void deleteAbandoned_keepsGoingPastARowThatFails() {
    var broken = uploading(null);
    var next = uploading(null);
    when(repository.findUploadingBefore(NOW.minus(Duration.ofHours(24)), 10))
        .thenReturn(List.of(broken, next));
    doThrow(new IllegalStateException("fk")).when(deleteMedia).delete(broken.id());

    assertEquals(1, usecase.deleteAbandoned(Duration.ofHours(24), 10));
    verify(deleteMedia).delete(next.id());
  }

  @Test
  void deleteAbandoned_deletesUploadsOlderThanTheCutoff_toleratingCascadedThumbnails() {
    var original = uploading(null);
    var thumbnail = uploading(original.id());
    when(repository.findUploadingBefore(NOW.minus(Duration.ofHours(24)), 10))
        .thenReturn(List.of(original, thumbnail));
    doThrow(new GlobalOpenCopException("gone", HttpStatus.NOT_FOUND))
        .when(deleteMedia)
        .delete(thumbnail.id());

    assertEquals(1, usecase.deleteAbandoned(Duration.ofHours(24), 10));
    verify(deleteMedia).delete(original.id());
  }

  private static MediaRecord withStatus(MediaRecord r, MediaStatus status) {
    return new MediaRecord(
        r.id(),
        r.blobKey(),
        r.originalFilename(),
        r.contentType(),
        r.sizeBytes(),
        r.access(),
        r.creatorId(),
        r.ownerId(),
        r.createdAt(),
        r.mimeType(),
        r.attributes(),
        r.thumbnailOf(),
        r.usage(),
        status);
  }

  /** The file as its source keeps it: uploaded and owned by no user, and ready. */
  private MediaRecord keptBySource(MediaRecord r) {
    var kept =
        new MediaRecord(
            r.id(),
            r.blobKey(),
            r.originalFilename(),
            r.contentType(),
            r.sizeBytes(),
            r.access(),
            null,
            null,
            r.createdAt(),
            r.mimeType(),
            r.attributes(),
            r.thumbnailOf(),
            r.usage(),
            MediaStatus.READY);
    when(repository.findById(kept.id())).thenReturn(Optional.of(kept));
    return kept;
  }

  private MediaRecord uploading(UUID thumbnailOf) {
    var id = UUID.randomUUID();
    var mediaRecord =
        new MediaRecord(
            id,
            "media/" + id + "/brief.pdf",
            "brief.pdf",
            MediaContentType.DOCUMENT,
            1,
            MediaAccess.SCOPED,
            USER_ID,
            USER_ID,
            NOW,
            "application/pdf",
            null,
            thumbnailOf,
            MediaUsage.EVENT_DETAIL,
            MediaStatus.UPLOADING);
    when(repository.findById(id)).thenReturn(Optional.of(mediaRecord));
    return mediaRecord;
  }
}
