// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.model.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import com.opencop.core.sdk.ports.integration.connection.media.MediaAttachment;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * The record is on the wire: one already in the raw topic or its dead-letter topic must still be
 * read as it was written.
 */
class AttachmentsReportedTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final UUID INTEGRATION_ID =
      UUID.fromString("4de74721-1dcc-4ce4-8124-c82a284f3a62");
  private static final String SHA256 = "0123456789abcdef".repeat(4);

  @Test
  void attachmentsAreReadBackAsTheyWereReported() {
    var attached =
        List.of(new MediaAttachment("marker-1", SHA256), new MediaAttachment("marker-2", SHA256));

    var read =
        JSON.readValue(
            JSON.writeValueAsBytes(AttachmentsReported.of(INTEGRATION_ID, attached)),
            AttachmentsReported.class);

    assertThat(read.integrationId()).isEqualTo(INTEGRATION_ID);
    assertThat(read.mediaAttachments()).isEqualTo(attached);
  }

  @Test
  void eachAttachmentNamesItsObjectAndTheFilesSha256() {
    assertThat(
            JSON.writeValueAsString(
                AttachmentsReported.of(
                    INTEGRATION_ID, List.of(new MediaAttachment("marker-1", SHA256)))))
        .isEqualTo(
            "{\"integrationId\":\"4de74721-1dcc-4ce4-8124-c82a284f3a62\",\"attachments\":["
                + "{\"objectId\":\"marker-1\",\"sha256\":\""
                + SHA256
                + "\"}]}");
  }

  @Test
  void anAttachmentNamingNoFileFailsTheRecord() {
    var read =
        JSON.readValue(
            "{\"integrationId\":\"4de74721-1dcc-4ce4-8124-c82a284f3a62\",\"attachments\":["
                + "{\"objectId\":\"marker-1\",\"sha256\":\"not-a-hash\"}]}",
            AttachmentsReported.class);

    assertThatIllegalArgumentException().isThrownBy(read::mediaAttachments);
  }
}
