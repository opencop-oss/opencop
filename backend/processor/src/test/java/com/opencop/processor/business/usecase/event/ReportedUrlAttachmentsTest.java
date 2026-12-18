// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.github.benmanes.caffeine.cache.Caffeine;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.model.media.MediaUrlRecord;
import com.opencop.core.sdk.model.media.StreamKind;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.UrlAttachment;
import com.opencop.core.sdk.ports.gateway.media.EventAttachmentRepository;
import com.opencop.core.sdk.ports.gateway.media.MediaUrlRepository;
import com.opencop.processor.business.model.event.ReportedUrls;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.RejectedExecutionException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionOperations;

class ReportedUrlAttachmentsTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");
  private static final String OBJECT_ID = "track-42";
  private static final String URL = "rtsp://cam.example.com/live";
  private static final UUID INTEGRATION_ID =
      UUID.fromString("00000000-0000-0000-0000-0000000000a1");
  private static final UUID OTHER_INTEGRATION_ID =
      UUID.fromString("00000000-0000-0000-0000-0000000000a2");
  private static final int ATTACHMENT_LIMIT = 20;

  /** The source as the write guard holds it: live and bound to the reporting integration. */
  private static ConnectionWriteGuard boundGuard() {
    return guardHolding(new HeldConnection(false, INTEGRATION_ID));
  }

  private static ConnectionWriteGuard guardHolding(HeldConnection held) {
    var guard = mock(ConnectionWriteGuard.class);
    when(guard.hold(SOURCE_ID)).thenReturn(Optional.of(held));
    return guard;
  }

  private ReportedUrlAttachments boundUrlService(
      StreamKindResolver resolver,
      MediaUrlRepository mediaUrlRepo,
      EventAttachmentRepository attachmentRepo) {
    return urlService(boundGuard(), resolver, mediaUrlRepo, attachmentRepo);
  }

  private static ReportedUrlAttachments urlService(
      ConnectionWriteGuard guard, StreamKindResolver resolver, MediaUrlRepository mediaUrlRepo) {
    return urlService(guard, resolver, mediaUrlRepo, mock(EventAttachmentRepository.class));
  }

  private static ReportedUrlAttachments urlService(
      ConnectionWriteGuard guard,
      StreamKindResolver resolver,
      MediaUrlRepository mediaUrlRepo,
      EventAttachmentRepository attachmentRepo) {
    return new ReportedUrlAttachments(
        mediaUrlRepo,
        attachmentRepo,
        Caffeine.newBuilder().build(),
        resolver,
        TransactionOperations.withoutTransaction(),
        new ReportedAttachmentRules(guard, ATTACHMENT_LIMIT));
  }

  private static StreamKindResolver resolverReturning(StreamKind kind) {
    var resolver = mock(StreamKindResolver.class);
    when(resolver.resolve(any())).thenReturn(CompletableFuture.completedFuture(Optional.of(kind)));
    return resolver;
  }

  @Test
  void attachBatch_savesResolvedKind() {
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var attachmentRepo = mock(EventAttachmentRepository.class);
    var service =
        boundUrlService(resolverReturning(StreamKind.MPEGTS), mediaUrlRepo, attachmentRepo);

    attach(service, INTEGRATION_ID, OBJECT_ID, "https://172.28.1.14/stream/abc");

    var saved = ArgumentCaptor.forClass(MediaUrlRecord.class);
    verify(mediaUrlRepo).save(saved.capture());
    assertThat(saved.getValue().streamKind()).isEqualTo(StreamKind.MPEGTS);
    verify(attachmentRepo).save(eq(SOURCE_ID), eq(OBJECT_ID), any(UUID.class));
  }

  /** The id names the source, the event and the URL; a different one would attach them again. */
  @Test
  void attachBatch_keepsTheAttachmentIdOfTheSourceEventAndUrl() {
    var attachmentRepo = mock(EventAttachmentRepository.class);
    var service =
        boundUrlService(
            resolverReturning(StreamKind.RTSP), mock(MediaUrlRepository.class), attachmentRepo);

    attach(service, INTEGRATION_ID, OBJECT_ID, URL);

    var expected =
        UUID.nameUUIDFromBytes(
            "00000000-0000-0000-0000-000000000001:track-42:event-video:rtsp://cam.example.com/live"
                .getBytes(StandardCharsets.UTF_8));
    verify(attachmentRepo).save(SOURCE_ID, OBJECT_ID, expected);
  }

  @Test
  void attachBatch_attachesRtspWithResolvedKind() {
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var service =
        boundUrlService(
            resolverReturning(StreamKind.RTSP),
            mediaUrlRepo,
            mock(EventAttachmentRepository.class));

    attach(service, INTEGRATION_ID, OBJECT_ID, "rtsp://cam.example/live");

    var saved = ArgumentCaptor.forClass(MediaUrlRecord.class);
    verify(mediaUrlRepo).save(saved.capture());
    assertThat(saved.getValue().streamKind()).isEqualTo(StreamKind.RTSP);
  }

  @Test
  void attachBatch_attachesSrtWithResolvedKindAndALowercaseScheme() {
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var service =
        boundUrlService(
            resolverReturning(StreamKind.SRT), mediaUrlRepo, mock(EventAttachmentRepository.class));

    attach(service, INTEGRATION_ID, OBJECT_ID, "SRT://relay.example:9000?streamid=compass");

    var saved = ArgumentCaptor.forClass(MediaUrlRecord.class);
    verify(mediaUrlRepo).save(saved.capture());
    assertThat(saved.getValue().streamKind()).isEqualTo(StreamKind.SRT);
    assertThat(saved.getValue().url()).isEqualTo("srt://relay.example:9000?streamid=compass");
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "http://cam/stream",
        "ftp://cam/stream",
        "https://bad host/",
        "https://user:pw@cam/stream",
        "rtsp://user:pw@cam/live",
        "rtsp://cam/live?token=1",
        "https:///no-host",
        "srt://relay:9000?passphrase=supersecretpassphrase",
        "srt://relay",
        "srt://relay:70000"
      })
  void attachBatch_skipsUnattachableUrls(String url) {
    var resolver = resolverReturning(StreamKind.MJPEG);
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var service = boundUrlService(resolver, mediaUrlRepo, mock(EventAttachmentRepository.class));

    attach(service, INTEGRATION_ID, OBJECT_ID, url);

    verifyNoInteractions(resolver, mediaUrlRepo);
  }

  @Test
  void attachBatch_skipsOverLongUrls() {
    var resolver = resolverReturning(StreamKind.MJPEG);
    var service =
        boundUrlService(
            resolver, mock(MediaUrlRepository.class), mock(EventAttachmentRepository.class));

    attach(service, INTEGRATION_ID, OBJECT_ID, "https://cam/" + "a".repeat(2100));

    verifyNoInteractions(resolver);
  }

  @Test
  void attachBatch_addsANewUrlAlongsideTheFirst() {
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var attachmentRepo = mock(EventAttachmentRepository.class);
    var service = boundUrlService(resolverReturning(StreamKind.HLS), mediaUrlRepo, attachmentRepo);

    attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one");
    attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/two");

    var saved = ArgumentCaptor.forClass(MediaUrlRecord.class);
    verify(mediaUrlRepo, times(2)).save(saved.capture());
    assertThat(saved.getAllValues())
        .extracting(MediaUrlRecord::url)
        .containsExactly("https://h/one", "https://h/two");
    assertThat(saved.getAllValues()).extracting(MediaUrlRecord::id).doesNotHaveDuplicates();
    verify(attachmentRepo, times(2)).save(eq(SOURCE_ID), eq(OBJECT_ID), any(UUID.class));
  }

  @Test
  void attachBatch_ignoresTheSameUrlAgain() {
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var service =
        boundUrlService(
            resolverReturning(StreamKind.HLS), mediaUrlRepo, mock(EventAttachmentRepository.class));

    attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one");
    attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one");

    verify(mediaUrlRepo, times(1)).save(any());
  }

  @Test
  void attachBatch_givesTheSameUrlOnDifferentEventsItsOwnAttachment() {
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var service =
        boundUrlService(
            resolverReturning(StreamKind.HLS), mediaUrlRepo, mock(EventAttachmentRepository.class));

    attach(service, INTEGRATION_ID, "track-1", "https://h/one");
    attach(service, INTEGRATION_ID, "track-2", "https://h/one");

    var saved = ArgumentCaptor.forClass(MediaUrlRecord.class);
    verify(mediaUrlRepo, times(2)).save(saved.capture());
    assertThat(saved.getAllValues()).extracting(MediaUrlRecord::id).doesNotHaveDuplicates();
  }

  @Test
  void attachBatch_stopsAtThePerEventAttachmentLimit() {
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var attachmentRepo = mock(EventAttachmentRepository.class);
    when(attachmentRepo.countAttachmentsByObjectId(SOURCE_ID, OBJECT_ID))
        .thenReturn(ATTACHMENT_LIMIT);
    var resolver = resolverReturning(StreamKind.HLS);
    var service = boundUrlService(resolver, mediaUrlRepo, attachmentRepo);

    attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one");

    verifyNoInteractions(resolver, mediaUrlRepo);
  }

  @Test
  void attachBatch_attachesUntilTheLastFreeSlot() {
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var attachmentRepo = mock(EventAttachmentRepository.class);
    when(attachmentRepo.countAttachmentsByObjectId(SOURCE_ID, OBJECT_ID))
        .thenReturn(ATTACHMENT_LIMIT - 1);
    var service = boundUrlService(resolverReturning(StreamKind.HLS), mediaUrlRepo, attachmentRepo);

    attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one");

    verify(mediaUrlRepo, times(1)).save(any());
  }

  @Test
  void attachBatch_doesNotResolveOrSaveWhenAttachmentAlreadyExists() {
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var attachmentRepo = mock(EventAttachmentRepository.class);
    when(attachmentRepo.exists(eq(SOURCE_ID), eq(OBJECT_ID), any())).thenReturn(true);
    var resolver = resolverReturning(StreamKind.HLS);
    var service = boundUrlService(resolver, mediaUrlRepo, attachmentRepo);

    attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one");

    verify(mediaUrlRepo, never()).save(any());
    verifyNoInteractions(resolver);
  }

  @Test
  void attachBatch_savesNothingWhenTheKindCannotBeResolved() {
    var resolver = mock(StreamKindResolver.class);
    when(resolver.resolve(any()))
        .thenReturn(CompletableFuture.completedFuture(Optional.<StreamKind>empty()));
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var service = boundUrlService(resolver, mediaUrlRepo, mock(EventAttachmentRepository.class));

    attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one");

    verify(mediaUrlRepo, never()).save(any());
  }

  @Test
  void attachBatch_doesNotSaveWhenTheEventFilledUpDuringTheProbe() {
    var attachments = mock(EventAttachmentRepository.class);
    when(attachments.countAttachmentsByObjectId(SOURCE_ID, OBJECT_ID))
        .thenReturn(0, ATTACHMENT_LIMIT);
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var service = boundUrlService(resolverReturning(StreamKind.HLS), mediaUrlRepo, attachments);

    attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one");

    verify(mediaUrlRepo, never()).save(any());
  }

  @Test
  void attachBatch_doesNotResolveTwiceWhileKindIsPending() {
    var pending = new CompletableFuture<Optional<StreamKind>>();
    var resolver = mock(StreamKindResolver.class);
    when(resolver.resolve(any())).thenReturn(pending);
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var service = boundUrlService(resolver, mediaUrlRepo, mock(EventAttachmentRepository.class));

    attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one");
    attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one");
    verify(resolver, times(1)).resolve(any());
    verify(mediaUrlRepo, never()).save(any());

    pending.complete(Optional.of(StreamKind.HLS));

    verify(mediaUrlRepo, times(1)).save(any());
  }

  @Test
  void attachBatch_swallowsSaveFailureAndBacksOff() {
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    doThrow(new RuntimeException("DB error")).when(mediaUrlRepo).save(any());
    var service =
        boundUrlService(
            resolverReturning(StreamKind.HLS), mediaUrlRepo, mock(EventAttachmentRepository.class));

    assertThatNoException()
        .isThrownBy(() -> attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one"));
    attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one");

    // The claim holds after a failure, so a persistent fault isn't retried on every record.
    verify(mediaUrlRepo, times(1)).save(any());
  }

  @Test
  void attachBatch_swallowsEventLinkFailure() {
    var attachmentRepo = mock(EventAttachmentRepository.class);
    doThrow(new RuntimeException("DB error")).when(attachmentRepo).save(any(), any(), any());
    var service =
        boundUrlService(
            resolverReturning(StreamKind.HLS), mock(MediaUrlRepository.class), attachmentRepo);

    assertThatNoException()
        .isThrownBy(() -> attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one"));
  }

  @Test
  void attachBatch_swallowsResolverRejectionAndExistsFailure() {
    var rejecting = mock(StreamKindResolver.class);
    when(rejecting.resolve(any())).thenThrow(new RejectedExecutionException("queue full"));
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var service = boundUrlService(rejecting, mediaUrlRepo, mock(EventAttachmentRepository.class));

    assertThatNoException()
        .isThrownBy(() -> attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one"));

    var failingExists = mock(EventAttachmentRepository.class);
    when(failingExists.exists(any(), any(), any())).thenThrow(new RuntimeException("DB down"));
    var second = boundUrlService(resolverReturning(StreamKind.HLS), mediaUrlRepo, failingExists);

    assertThatNoException()
        .isThrownBy(() -> attach(second, INTEGRATION_ID, OBJECT_ID, "https://h/one"));
    verify(mediaUrlRepo, never()).save(any());
  }

  @Test
  void attachBatch_runsBothWritesInsideTheTransaction() {
    var transaction = mock(TransactionOperations.class);
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var service =
        new ReportedUrlAttachments(
            mediaUrlRepo,
            mock(EventAttachmentRepository.class),
            Caffeine.newBuilder().build(),
            resolverReturning(StreamKind.HLS),
            transaction,
            new ReportedAttachmentRules(boundGuard(), ATTACHMENT_LIMIT));
    // The check before the probe runs in a transaction of its own; the write's is then refused.
    when(transaction.execute(any()))
        .thenAnswer(call -> call.<TransactionCallback<?>>getArgument(0).doInTransaction(null))
        .thenReturn(false);

    attach(service, INTEGRATION_ID, OBJECT_ID, "https://h/one");

    verify(transaction, times(2)).execute(any());
    verify(mediaUrlRepo, never()).save(any());
  }

  @Test
  void attachBatch_ignoresAReportOfAnIntegrationTheSourceIsNotBoundTo() {
    var resolver = resolverReturning(StreamKind.HLS);
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var service =
        urlService(
            guardHolding(new HeldConnection(false, OTHER_INTEGRATION_ID)), resolver, mediaUrlRepo);

    attach(service, INTEGRATION_ID, OBJECT_ID, "https://evil.example.com/s");

    verifyNoInteractions(resolver, mediaUrlRepo);
  }

  @Test
  void attachBatch_ignoresAReportForADeletedSource() {
    var resolver = resolverReturning(StreamKind.HLS);
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var service =
        urlService(guardHolding(new HeldConnection(true, INTEGRATION_ID)), resolver, mediaUrlRepo);

    attach(service, INTEGRATION_ID, OBJECT_ID, "https://cam.example/s");

    verifyNoInteractions(resolver, mediaUrlRepo);
  }

  /** Only an integration's own mappers can be trusted to report what its connections carry. */
  @Test
  void attachBatch_ignoresAReportFromAMapperOfNoIntegration() {
    var guard = boundGuard();
    var resolver = resolverReturning(StreamKind.HLS);
    var service = urlService(guard, resolver, mock(MediaUrlRepository.class));

    attach(service, null, OBJECT_ID, "https://cam.example/s");

    verifyNoInteractions(guard, resolver);
  }

  @Test
  void attachBatch_ignoresTheUrlWhenTheSourceCannotBeChecked() {
    var guard = mock(ConnectionWriteGuard.class);
    when(guard.hold(SOURCE_ID)).thenThrow(new RuntimeException("DB down"));
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var service = urlService(guard, resolverReturning(StreamKind.HLS), mediaUrlRepo);

    assertThatNoException()
        .isThrownBy(() -> attach(service, INTEGRATION_ID, OBJECT_ID, "https://cam.example/s"));

    verifyNoInteractions(mediaUrlRepo);
  }

  /** A busy feed must not query the source for every event it refuses. */
  @Test
  void attachBatch_checksARefusedReporterOnceAcrossEvents() {
    var guard = guardHolding(new HeldConnection(false, OTHER_INTEGRATION_ID));
    var service =
        urlService(guard, resolverReturning(StreamKind.HLS), mock(MediaUrlRepository.class));

    attach(service, INTEGRATION_ID, "track-1", "https://cam.example/a");
    attach(service, INTEGRATION_ID, "track-2", "https://cam.example/b");

    verify(guard, times(1)).hold(SOURCE_ID);
  }

  @Test
  void attachBatch_doesNotQueryTheSourceForAnUnattachableUrl() {
    var guard = boundGuard();
    var service =
        urlService(guard, resolverReturning(StreamKind.HLS), mock(MediaUrlRepository.class));

    attach(service, INTEGRATION_ID, OBJECT_ID, "http://cam.example/plain");

    verifyNoInteractions(guard);
  }

  /** The check before the probe is cached; the write checks the source again, as it holds it. */
  @Test
  void attachBatch_attachesNothingWhenTheSourceMovedBeforeTheWrite() {
    var guard = mock(ConnectionWriteGuard.class);
    when(guard.hold(SOURCE_ID))
        .thenReturn(Optional.of(new HeldConnection(false, INTEGRATION_ID)))
        .thenReturn(Optional.of(new HeldConnection(false, OTHER_INTEGRATION_ID)));
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var attachmentRepo = mock(EventAttachmentRepository.class);
    var service =
        urlService(guard, resolverReturning(StreamKind.HLS), mediaUrlRepo, attachmentRepo);

    attach(service, INTEGRATION_ID, OBJECT_ID, "https://cam.example/s");

    verify(mediaUrlRepo, never()).save(any());
    verify(attachmentRepo, never()).save(any(), any(), any());
  }

  /** Each report on its own: one whose probe cannot start does not stop the next. */
  @Test
  void attachBatch_attachesTheNextReportWhenOneFails() {
    var resolver = mock(StreamKindResolver.class);
    when(resolver.resolve(any()))
        .thenThrow(new IllegalStateException("probe failed"))
        .thenReturn(CompletableFuture.completedFuture(Optional.of(StreamKind.MJPEG)));
    var mediaUrlRepo = mock(MediaUrlRepository.class);
    var service = boundUrlService(resolver, mediaUrlRepo, mock(EventAttachmentRepository.class));

    service.attachBatch(
        List.of(
            new ReportedUrls(
                SOURCE_ID,
                INTEGRATION_ID,
                List.of(
                    new UrlAttachment(OBJECT_ID, "https://h/one"),
                    new UrlAttachment(OBJECT_ID, "https://h/two")))));

    verify(mediaUrlRepo).save(argThat(saved -> saved.url().equals("https://h/two")));
  }

  /** Attaches one URL the source's mapper reported, as a published batch's only report. */
  private static void attach(
      ReportedUrlAttachments service, UUID integrationId, String objectId, String url) {
    service.attachBatch(
        List.of(
            new ReportedUrls(SOURCE_ID, integrationId, List.of(new UrlAttachment(objectId, url)))));
  }
}
