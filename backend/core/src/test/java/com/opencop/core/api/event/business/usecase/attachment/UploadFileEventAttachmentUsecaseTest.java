// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.event.business.usecase.attachment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.opencop.core.api.event.business.policy.EventAttachmentPolicy;
import com.opencop.core.api.event.ports.business.usecase.attachment.CompleteEventAttachmentUploadCommand;
import com.opencop.core.api.event.ports.business.usecase.attachment.StartEventAttachmentUploadCommand;
import com.opencop.core.api.event.ports.business.usecase.attachment.StartEventAttachmentUploadCommand.PlannedFile;
import com.opencop.core.api.general.ports.usecase.media.AttachmentView;
import com.opencop.core.api.general.ports.usecase.media.DirectMediaUpload;
import com.opencop.core.api.general.ports.usecase.media.MediaView;
import com.opencop.core.api.general.ports.usecase.media.RetrieveMedia;
import com.opencop.core.sdk.component.security.TestPrincipals;
import com.opencop.core.sdk.model.media.MediaAccess;
import com.opencop.core.sdk.model.media.MediaContentType;
import com.opencop.core.sdk.model.media.MediaRecord;
import com.opencop.core.sdk.model.media.MediaStatus;
import com.opencop.core.sdk.model.media.MediaUsage;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.gateway.media.EventAttachmentRepository;
import com.opencop.core.sdk.technical.security.OpenCopPrincipal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.PlatformTransactionManager;

class UploadFileEventAttachmentUsecaseTest {

  private static final UUID SOURCE_ID = UUID.randomUUID();
  private static final String OBJECT_ID = "event-1";
  private static final UUID USER_ID = UUID.randomUUID();

  private final DirectMediaUpload directMediaUpload = mock(DirectMediaUpload.class);
  private final RetrieveMedia retrieveMedia = mock(RetrieveMedia.class);
  private final EventAttachmentRepository eventAttachmentRepository =
      mock(EventAttachmentRepository.class);
  private final EventAttachmentPolicy attachmentPolicy = mock(EventAttachmentPolicy.class);
  private UploadFileEventAttachmentUsecase usecase;

  @BeforeEach
  void setUp() {
    usecase =
        new UploadFileEventAttachmentUsecase(
            directMediaUpload,
            retrieveMedia,
            eventAttachmentRepository,
            attachmentPolicy,
            mock(PlatformTransactionManager.class));
  }

  @Test
  void start_reservesTheFileAndItsThumbnail_andReturnsWhereToSendThem() {
    var original = mediaRecord(null);
    var thumbnail = mediaRecord(original.id());
    when(directMediaUpload.reserve(
            USER_ID, "brief.pdf", 10L, MediaAccess.SCOPED, null, MediaUsage.EVENT_DETAIL))
        .thenReturn(original);
    when(directMediaUpload.reserve(
            USER_ID, "t.webp", 2L, MediaAccess.SCOPED, original.id(), MediaUsage.EVENT_DETAIL))
        .thenReturn(thumbnail);
    when(directMediaUpload.uploadUrl(original)).thenReturn("put-original");
    when(directMediaUpload.uploadUrl(thumbnail)).thenReturn("put-thumbnail");

    var upload =
        usecase.start(
            new StartEventAttachmentUploadCommand(
                principal(),
                SOURCE_ID,
                OBJECT_ID,
                new PlannedFile("brief.pdf", 10L),
                new PlannedFile("t.webp", 2L)));

    assertEquals(original.id(), upload.id());
    assertEquals("put-original", upload.uploadUrl());
    assertEquals("application/pdf", upload.contentType());
    assertEquals(thumbnail.id(), upload.thumbnail().id());
    assertEquals("put-thumbnail", upload.thumbnail().uploadUrl());
    var order = inOrder(attachmentPolicy, directMediaUpload, eventAttachmentRepository);
    order.verify(attachmentPolicy).assertCanCreate(any(), any(), any());
    order.verify(directMediaUpload, times(2)).reserve(any(), any(), anyLong(), any(), any(), any());
    order.verify(eventAttachmentRepository).save(SOURCE_ID, OBJECT_ID, original.id());
  }

  @Test
  void start_whenNotAllowed_reservesNothing() {
    doThrow(new GlobalOpenCopException("archived", HttpStatus.CONFLICT))
        .when(attachmentPolicy)
        .assertCanCreate(any(), any(), any());

    assertThrows(
        GlobalOpenCopException.class,
        () ->
            usecase.start(
                new StartEventAttachmentUploadCommand(
                    principal(), SOURCE_ID, OBJECT_ID, new PlannedFile("a.pdf", 1L), null)));

    verify(directMediaUpload, never()).reserve(any(), any(), anyLong(), any(), any(), any());
  }

  @Test
  void complete_pendingUpload_marksItReady() throws Exception {
    var pending = mediaRecord(null, MediaStatus.UPLOADING);
    when(directMediaUpload.requireOwnUpload(pending.id(), USER_ID)).thenReturn(pending);
    when(retrieveMedia.getWithoutAccessCheck(pending.id()))
        .thenReturn(new MediaView(pending, "read-url", List.of()));

    var view = (AttachmentView.File) usecase.complete(complete(pending.id()));

    assertEquals("read-url", view.url());
    verify(directMediaUpload).complete(pending.id(), USER_ID);
    verify(directMediaUpload, never()).discardPending(any(), any());
  }

  @Test
  void complete_alreadyReady_returnsItWithoutCheckingTheCapOrDiscarding() throws Exception {
    var ready = mediaRecord(null, MediaStatus.READY);
    when(directMediaUpload.requireOwnUpload(ready.id(), USER_ID)).thenReturn(ready);
    when(retrieveMedia.getWithoutAccessCheck(ready.id()))
        .thenReturn(new MediaView(ready, "read-url", List.of()));

    usecase.complete(complete(ready.id()));

    verify(attachmentPolicy, never()).assertUploadsWithinCap(any(), any());
    verify(directMediaUpload, never()).complete(any(), any());
    verify(directMediaUpload, never()).discardPending(any(), any());
  }

  @Test
  void complete_overTheCap_discardsOnlyTheCallersPendingUpload() {
    var pending = mediaRecord(null, MediaStatus.UPLOADING);
    when(directMediaUpload.requireOwnUpload(pending.id(), USER_ID)).thenReturn(pending);
    doThrow(new GlobalOpenCopException("cap", HttpStatus.BAD_REQUEST))
        .when(attachmentPolicy)
        .assertUploadsWithinCap(SOURCE_ID, OBJECT_ID);

    assertThrows(GlobalOpenCopException.class, () -> usecase.complete(complete(pending.id())));

    verify(directMediaUpload).discardPending(pending.id(), USER_ID);
    verify(directMediaUpload, never()).complete(any(), any());
  }

  @Test
  void complete_someoneElsesAttachment_isRefusedBeforeAnyCapCheckOrDiscard() {
    var id = UUID.randomUUID();
    when(directMediaUpload.requireOwnUpload(id, USER_ID))
        .thenThrow(new GlobalOpenCopException("not yours", HttpStatus.FORBIDDEN));

    assertThrows(GlobalOpenCopException.class, () -> usecase.complete(complete(id)));

    verify(attachmentPolicy, never()).assertUploadsWithinCap(any(), any());
    verify(directMediaUpload, never()).discardPending(any(), any());
  }

  @Test
  void complete_withoutEditRights_touchesNothing() {
    var id = UUID.randomUUID();
    doThrow(new GlobalOpenCopException("archived", HttpStatus.CONFLICT))
        .when(attachmentPolicy)
        .assertCanCompleteUpload(any(), any(), any(), any());

    assertThrows(GlobalOpenCopException.class, () -> usecase.complete(complete(id)));

    verify(directMediaUpload, never()).requireOwnUpload(any(), any());
    verify(directMediaUpload, never()).discardPending(any(), any());
  }

  private static CompleteEventAttachmentUploadCommand complete(UUID id) {
    return new CompleteEventAttachmentUploadCommand(principal(), SOURCE_ID, OBJECT_ID, id);
  }

  private static OpenCopPrincipal principal() {
    return TestPrincipals.oidcPrincipal(USER_ID);
  }

  private static MediaRecord mediaRecord(UUID thumbnailOf) {
    return mediaRecord(thumbnailOf, MediaStatus.READY);
  }

  private static MediaRecord mediaRecord(UUID thumbnailOf, MediaStatus status) {
    var id = UUID.randomUUID();
    return new MediaRecord(
        id,
        "media/" + id,
        "brief.pdf",
        MediaContentType.DOCUMENT,
        10,
        MediaAccess.SCOPED,
        USER_ID,
        USER_ID,
        Instant.now(),
        "application/pdf",
        null,
        thumbnailOf,
        MediaUsage.EVENT_DETAIL,
        status);
  }
}
