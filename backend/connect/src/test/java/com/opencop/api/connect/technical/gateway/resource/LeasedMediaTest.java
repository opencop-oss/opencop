// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.api.connect.technical.gateway.resource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.opencop.api.connect.ports.gateway.hostrecord.HostRecordPublisher;
import com.opencop.api.connect.ports.usecase.media.ConnectionMediaStores;
import com.opencop.core.sdk.ports.integration.connection.media.KeptMedia;
import com.opencop.core.sdk.ports.integration.connection.media.MediaAttachment;
import java.io.ByteArrayInputStream;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Named with the connection's source and integration, so only its own media is kept and linked. */
class LeasedMediaTest {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
  private static final UUID INTEGRATION_ID =
      UUID.fromString("4de74721-1dcc-4ce4-8124-c82a284f3a62");
  private static final String SHA256 = "a".repeat(64);

  private final ConnectionMediaStores stores = mock(ConnectionMediaStores.class);
  private final HostRecordPublisher hostRecords = mock(HostRecordPublisher.class);
  private final Lease lease = new Lease("test");
  private final LeasedMedia media =
      new LeasedMedia(stores, hostRecords, SOURCE_ID, INTEGRATION_ID, lease);

  @Test
  void keepsAFileAsTheConnectionsSourcesMedia() throws Exception {
    var content = new ByteArrayInputStream(new byte[] {1});
    when(stores.keep(SOURCE_ID, INTEGRATION_ID, "photo.jpg", content))
        .thenReturn(new KeptMedia.Kept(SHA256));

    assertThat(media.keep("photo.jpg", content)).isEqualTo(new KeptMedia.Kept(SHA256));
  }

  @Test
  void attachesThroughTheHostsRecordsAboutTheSource() {
    var attachments = List.of(new MediaAttachment("marker-1", SHA256));

    media.attach(attachments);

    verify(hostRecords).reportAttachments(SOURCE_ID, INTEGRATION_ID, attachments);
  }

  @Test
  void attachingNothingSendsNothing() {
    media.attach(List.of());

    verifyNoInteractions(hostRecords);
  }

  @Test
  void nothingIsKeptOrAttachedOnceTheLeaseEnded() {
    lease.revoke();
    var content = new ByteArrayInputStream(new byte[] {1});
    var attachments = List.of(new MediaAttachment("marker-1", SHA256));

    assertThatIllegalStateException().isThrownBy(() -> media.keep("photo.jpg", content));
    assertThatIllegalStateException().isThrownBy(() -> media.attach(attachments));
    verifyNoInteractions(stores, hostRecords);
  }
}
