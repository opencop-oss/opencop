// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.policy.media.ContentMediaIdPolicy;
import com.opencop.core.sdk.ports.gateway.connection.ConnectionWriteGuard;
import com.opencop.core.sdk.ports.gateway.media.EventAttachmentAssociation;
import com.opencop.core.sdk.ports.gateway.media.EventAttachmentRepository;
import com.opencop.core.sdk.ports.gateway.media.KeptMediaFiles;
import com.opencop.core.sdk.ports.integration.connection.media.MediaAttachment;
import com.opencop.processor.business.model.event.ReportedFiles;
import com.opencop.processor.business.policy.event.StorableObjectIdPolicy;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ReportedFileAttachmentsTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("4de74721-1dcc-4ce4-8124-c82a284f3a62");
  private static final UUID OTHER_INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-0000000000b2");
  private static final String OBJECT_ID = "marker-1";
  private static final String SHA256 = "a".repeat(64);
  private static final UUID MEDIA_ID = ContentMediaIdPolicy.sourceFileId(SOURCE_ID, SHA256);
  private static final int MAX_PER_EVENT = 20;

  private final ConnectionWriteGuard guard = mock(ConnectionWriteGuard.class);
  private final KeptMediaFiles keptFiles = mock(KeptMediaFiles.class);
  private final EventAttachmentRepository links = mock(EventAttachmentRepository.class);
  private final ReportedFileAttachments attachments =
      new ReportedFileAttachments(
          new ReportedAttachmentRules(guard, MAX_PER_EVENT), keptFiles, links);

  /** The file the record names by its content is the one its own source keeps. */
  @Test
  void linksEachFileItsSourceKeepsToItsObject() {
    boundTo(INTEGRATION_ID);
    when(keptFiles.keptAmong(List.of(MEDIA_ID))).thenReturn(Set.of(MEDIA_ID));

    attachments.linkBatch(List.of(reported()));

    verify(links).saveAll(List.of(link(OBJECT_ID, MEDIA_ID)));
  }

  /**
   * However many files a report attaches, what their objects have is read once and the new links
   * written once, and the limit counts the links the same report adds.
   */
  @Test
  void aReportOfManyFilesIsLinkedInOneReadAndOneWrite() {
    var shas = List.of("b".repeat(64), "c".repeat(64), "d".repeat(64));
    var mediaIds =
        shas.stream().map(sha -> ContentMediaIdPolicy.sourceFileId(SOURCE_ID, sha)).toList();
    var full = new HashSet<UUID>();
    for (var index = 0; index < MAX_PER_EVENT - 1; index++) {
      full.add(UUID.randomUUID());
    }
    boundTo(INTEGRATION_ID);
    when(keptFiles.keptAmong(mediaIds)).thenReturn(Set.copyOf(mediaIds));
    when(links.attachmentIdsByObjectId(SOURCE_ID, List.of("almost-full", OBJECT_ID)))
        .thenReturn(Map.of("almost-full", full));

    attachments.linkBatch(
        List.of(
            new ReportedFiles(
                SOURCE_ID,
                INTEGRATION_ID,
                List.of(
                    new MediaAttachment("almost-full", shas.get(0)),
                    new MediaAttachment("almost-full", shas.get(1)),
                    new MediaAttachment(OBJECT_ID, shas.get(2))))));

    verify(links).attachmentIdsByObjectId(SOURCE_ID, List.of("almost-full", OBJECT_ID));
    verify(links)
        .saveAll(List.of(link("almost-full", mediaIds.get(0)), link(OBJECT_ID, mediaIds.get(2))));
  }

  /** Reporting a file an object has already changes nothing. */
  @Test
  void aFileTheObjectHasAlreadyIsNotLinkedAgain() {
    boundTo(INTEGRATION_ID);
    when(keptFiles.keptAmong(List.of(MEDIA_ID))).thenReturn(Set.of(MEDIA_ID));
    when(links.attachmentIdsByObjectId(SOURCE_ID, List.of(OBJECT_ID)))
        .thenReturn(Map.of(OBJECT_ID, Set.of(MEDIA_ID)));

    attachments.linkBatch(List.of(reported()));

    verify(links).saveAll(List.of());
  }

  /** The same limit Core applies to operators, so a capability cannot go past it. */
  @Test
  void anObjectAtItsAttachmentLimitGetsNoMore() {
    var full = new HashSet<UUID>();
    for (var index = 0; index < MAX_PER_EVENT; index++) {
      full.add(UUID.randomUUID());
    }
    boundTo(INTEGRATION_ID);
    when(keptFiles.keptAmong(List.of(MEDIA_ID))).thenReturn(Set.of(MEDIA_ID));
    when(links.attachmentIdsByObjectId(SOURCE_ID, List.of(OBJECT_ID)))
        .thenReturn(Map.of(OBJECT_ID, full));

    attachments.linkBatch(List.of(reported()));

    verify(links).saveAll(List.of());
  }

  /** As Group Changes are: only while the source is live and bound to the reporter. */
  @Test
  void aSourceBoundToAnotherIntegrationLinksNothing() {
    boundTo(OTHER_INTEGRATION_ID);

    attachments.linkBatch(List.of(reported()));

    verifyNoInteractions(keptFiles, links);
  }

  @Test
  void aSourceGoneLinksNothing() {
    when(guard.hold(SOURCE_ID)).thenReturn(Optional.empty());

    attachments.linkBatch(List.of(reported()));

    verifyNoInteractions(keptFiles, links);
  }

  /** A file the source does not keep, such as one deleted since, is never linked. */
  @Test
  void aFileItsSourceDoesNotKeepIsNotLinked() {
    boundTo(INTEGRATION_ID);
    when(keptFiles.keptAmong(List.of(MEDIA_ID))).thenReturn(Set.of());

    attachments.linkBatch(List.of(reported()));

    verify(links).saveAll(List.of());
  }

  /** Linked, an id no table can hold would fail every record of the batch it is linked in. */
  @Test
  void aFileAttachedToAnIdNoTableCanHoldIsNotLinked() {
    var unstorable = "x".repeat(StorableObjectIdPolicy.MAX_LENGTH + 1);
    boundTo(INTEGRATION_ID);
    when(keptFiles.keptAmong(List.of(MEDIA_ID, MEDIA_ID))).thenReturn(Set.of(MEDIA_ID));

    attachments.linkBatch(
        List.of(
            new ReportedFiles(
                SOURCE_ID,
                INTEGRATION_ID,
                List.of(
                    new MediaAttachment(unstorable, SHA256),
                    new MediaAttachment(OBJECT_ID, SHA256)))));

    verify(links).attachmentIdsByObjectId(SOURCE_ID, List.of(OBJECT_ID));
    verify(links).saveAll(List.of(link(OBJECT_ID, MEDIA_ID)));
  }

  private static EventAttachmentAssociation link(String objectId, UUID mediaId) {
    return new EventAttachmentAssociation(SOURCE_ID, objectId, mediaId);
  }

  private static ReportedFiles reported() {
    return new ReportedFiles(
        SOURCE_ID, INTEGRATION_ID, List.of(new MediaAttachment(OBJECT_ID, SHA256)));
  }

  private void boundTo(UUID integrationId) {
    when(guard.hold(SOURCE_ID)).thenReturn(Optional.of(new HeldConnection(false, integrationId)));
  }
}
