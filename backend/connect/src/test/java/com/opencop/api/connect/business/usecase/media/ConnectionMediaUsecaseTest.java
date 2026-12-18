// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.business.usecase.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.api.connect.ports.gateway.media.MediaSpool;
import com.opencop.api.connect.ports.gateway.media.SpooledMedia;
import com.opencop.core.sdk.business.model.integration.connection.ConnectionRefusal;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.policy.media.ContentMediaIdPolicy;
import com.opencop.core.sdk.model.media.AttachmentRefusal;
import com.opencop.core.sdk.model.media.KeptMediaFile;
import com.opencop.core.sdk.model.media.MediaContentType;
import com.opencop.core.sdk.model.media.MediaUsage;
import com.opencop.core.sdk.ports.gateway.connection.GuardedConnectionWrites;
import com.opencop.core.sdk.ports.gateway.media.KeptMediaFiles;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import com.opencop.core.sdk.ports.integration.connection.ConnectionRefusedException;
import com.opencop.core.sdk.ports.integration.connection.media.KeptMedia;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class ConnectionMediaUsecaseTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("4de74721-1dcc-4ce4-8124-c82a284f3a62");
  private static final UUID OTHER_INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-0000000000b2");
  private static final String SHA256 = "0123456789abcdef".repeat(4);
  private static final UUID MEDIA_ID = ContentMediaIdPolicy.sourceFileId(SOURCE_ID, SHA256);
  private static final long MB = 1_024L * 1_024;

  private final MediaSpool spool = mock(MediaSpool.class);
  private final MediaStore mediaStore = mock(MediaStore.class);
  private final KeptMediaFiles keptFiles = mock(KeptMediaFiles.class);
  private final GuardedConnectionWrites writes = mock(GuardedConnectionWrites.class);
  private final SpooledMedia spooled = mock(SpooledMedia.class);
  private final InputStream content = new ByteArrayInputStream(new byte[] {1, 2, 3});
  private final ConnectionMediaUsecase media =
      new ConnectionMediaUsecase(spool, mediaStore, keptFiles, writes);

  /** Stored as it came, once its content named it, then written as the source's media. */
  @Test
  void aNewFileIsStoredAndKeptAsTheSourcesMediaUnderItsContentsId() throws Exception {
    spools(3);
    boundTo(INTEGRATION_ID);

    var kept = media.keep(SOURCE_ID, INTEGRATION_ID, "photo.jpg", content);

    assertThat(kept).isEqualTo(new KeptMedia.Kept(SHA256));
    verify(spool).spool(content, 25 * MB);
    var blobKey = ArgumentCaptor.forClass(String.class);
    verify(mediaStore).upload(blobKey.capture(), any(), eq(3L), eq("image/jpeg"), eq(MEDIA_ID));
    assertThat(blobKey.getValue()).contains(MEDIA_ID.toString()).endsWith("photo.jpg");
    verify(keptFiles)
        .keep(
            List.of(
                new KeptMediaFile(
                    MEDIA_ID,
                    blobKey.getValue(),
                    "photo.jpg",
                    MediaContentType.IMAGE,
                    3,
                    "image/jpeg",
                    null)),
            MediaUsage.EVENT_DETAIL);
    verify(spooled).close();
  }

  /** Keeping the same file again, from a re-import or a new version, stores nothing more. */
  @Test
  void aFileKeptAlreadyIsNeitherStoredNorWrittenAgain() throws Exception {
    spools(3);
    when(keptFiles.keptAmong(List.of(MEDIA_ID))).thenReturn(Set.of(MEDIA_ID));

    var kept = media.keep(SOURCE_ID, INTEGRATION_ID, "photo.jpg", content);

    assertThat(kept).isEqualTo(new KeptMedia.Kept(SHA256));
    verifyNoInteractions(mediaStore, writes);
    verify(keptFiles, never()).keep(any(), any());
  }

  /** As a user's upload is: refused by its name's extension before anything is read. */
  @Test
  void aFileTheRulesRefuseByItsNameIsRefusedUnread() throws Exception {
    var kept = media.keep(SOURCE_ID, INTEGRATION_ID, "roads.kml", content);

    assertThat(kept).isEqualTo(new KeptMedia.Refused(AttachmentRefusal.UNSUPPORTED_TYPE));
    verifyNoInteractions(spool, mediaStore, keptFiles, writes);
  }

  /** Read no further than its format's cap, so an oversized file is never read whole. */
  @Test
  void aFileLargerThanItsFormatsCapIsRefused() throws Exception {
    when(spool.spool(content, 25 * MB)).thenReturn(Optional.empty());

    var kept = media.keep(SOURCE_ID, INTEGRATION_ID, "photo.jpg", content);

    assertThat(kept).isEqualTo(new KeptMedia.Refused(AttachmentRefusal.TOO_LARGE));
    verifyNoInteractions(mediaStore, keptFiles, writes);
  }

  @Test
  void anEmptyFileIsRefused() throws Exception {
    spools(0);

    var kept = media.keep(SOURCE_ID, INTEGRATION_ID, "photo.jpg", content);

    assertThat(kept).isEqualTo(new KeptMedia.Refused(AttachmentRefusal.EMPTY));
    verifyNoInteractions(mediaStore, writes);
    verify(spooled).close();
  }

  /**
   * A file stored for a connection moved meanwhile is refused, nothing is written, and it stays.
   */
  @Test
  void aFileForAConnectionMovedMeanwhileIsRefusedAndLeftStored() throws Exception {
    spools(3);
    boundTo(OTHER_INTEGRATION_ID);

    assertThatThrownBy(() -> media.keep(SOURCE_ID, INTEGRATION_ID, "photo.jpg", content))
        .isInstanceOfSatisfying(
            ConnectionRefusedException.class,
            refused -> assertThat(refused.reason()).isEqualTo(ConnectionRefusal.REBOUND));
    verify(mediaStore).upload(anyString(), any(), anyLong(), anyString(), eq(MEDIA_ID));
    verify(mediaStore, never()).delete(anyString());
    verify(keptFiles, never()).keep(any(), any());
  }

  /** A write that fails is thrown, and the file it stored stays for the try after. */
  @Test
  @SuppressWarnings("unchecked")
  void aFileWhoseWriteFailsIsLeftStored() throws Exception {
    spools(3);
    var failed = new IllegalStateException("database unavailable");
    when(writes.holding(eq(SOURCE_ID), any(Function.class))).thenThrow(failed);

    assertThatThrownBy(() -> media.keep(SOURCE_ID, INTEGRATION_ID, "photo.jpg", content))
        .isSameAs(failed);
    verify(mediaStore).upload(anyString(), any(), anyLong(), anyString(), eq(MEDIA_ID));
    verify(mediaStore, never()).delete(anyString());
  }

  /**
   * Two keeps of the same file at once both find it unkept and store it under the same key: one
   * keeps it, and the other's failing write must not delete what the first one's row points at.
   */
  @Test
  @SuppressWarnings("unchecked")
  void aKeepFailingAfterAnotherKeptTheSameFileLeavesItsFileInPlace() throws Exception {
    spools(3);
    var held = new HeldConnection(false, INTEGRATION_ID);
    when(writes.holding(eq(SOURCE_ID), any(Function.class)))
        .thenAnswer(
            call ->
                call.<Function<Optional<HeldConnection>, Object>>getArgument(1)
                    .apply(Optional.of(held)))
        .thenThrow(new IllegalStateException("database unavailable"));

    media.keep(SOURCE_ID, INTEGRATION_ID, "photo.jpg", content);
    assertThatThrownBy(() -> media.keep(SOURCE_ID, INTEGRATION_ID, "photo.jpg", content))
        .isInstanceOf(IllegalStateException.class);

    var blobKeys = ArgumentCaptor.forClass(String.class);
    verify(mediaStore, times(2))
        .upload(blobKeys.capture(), any(), anyLong(), anyString(), eq(MEDIA_ID));
    assertThat(blobKeys.getAllValues()).hasSize(2).containsOnly(blobKeys.getValue());
    verify(keptFiles).keep(any(), eq(MediaUsage.EVENT_DETAIL));
    verify(mediaStore, never()).delete(anyString());
  }

  private void spools(long sizeBytes) throws Exception {
    when(spool.spool(any(), anyLong())).thenReturn(Optional.of(spooled));
    when(spooled.sha256()).thenReturn(SHA256);
    when(spooled.sizeBytes()).thenReturn(sizeBytes);
    when(spooled.open()).thenAnswer(_ -> new ByteArrayInputStream(new byte[(int) sizeBytes]));
  }

  @SuppressWarnings("unchecked")
  private void boundTo(UUID integrationId) {
    var held = new HeldConnection(false, integrationId);
    when(writes.holding(eq(SOURCE_ID), any(Function.class)))
        .thenAnswer(
            call ->
                call.<Function<Optional<HeldConnection>, Object>>getArgument(1)
                    .apply(Optional.of(held)));
  }
}
