// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.endpoint.connection.extension;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.api.general.ports.usecase.connection.extension.ExtensionResult;
import com.opencop.core.sdk.business.model.integration.connection.extension.BinaryContent;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionResponse;
import io.swagger.v3.oas.models.media.Content;
import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import tools.jackson.databind.ObjectMapper;

class ExtensionResponseWriterTest {

  private static final byte[] PACKAGE = "zip bytes".getBytes(StandardCharsets.UTF_8);
  private static final String ZIP = "application/zip";

  private final ExtensionResponseWriter writer = new ExtensionResponseWriter(new ObjectMapper());

  /** A browser treats the bytes as a download only: never sniffed, sandboxed, never cached. */
  @Test
  void aDownloadIsStreamedAsASafeAttachmentAndItsContentClosed() throws Exception {
    var closed = new AtomicBoolean();
    var content =
        new ByteArrayInputStream(PACKAGE) {
          @Override
          public void close() {
            closed.set(true);
          }
        };
    var response = new MockHttpServletResponse();

    var entity =
        writer.write(
            new ExtensionResult(
                ExtensionResponse.binary(ZIP), new BinaryContent("mission.zip", content)),
            response);

    assertThat(entity).isNull();
    assertThat(response.getStatus()).isEqualTo(200);
    assertThat(response.getContentType()).isEqualTo(ZIP);
    assertThat(response.getHeader("Content-Disposition")).contains("attachment", "mission.zip");
    assertThat(response.getHeader("X-Content-Type-Options")).isEqualTo("nosniff");
    assertThat(response.getHeader("Content-Security-Policy")).isEqualTo("sandbox");
    assertThat(response.getHeader("Cache-Control")).isEqualTo("no-store");
    assertThat(response.getContentAsByteArray()).isEqualTo(PACKAGE);
    assertThat(closed).isTrue();
  }

  /**
   * The headers go out before any content is read, so content failing part-way fails the request
   * after them, and nothing waits for the whole file: a download is streamed, never buffered.
   */
  @Test
  void aDownloadsHeadersAreSentBeforeItsContentIsRead() throws Exception {
    var response = new MockHttpServletResponse();
    var committedAtFirstRead = new AtomicBoolean();
    // Read through read(), as a stream from storage is: a byte array's own transferTo skips it.
    var content =
        new FilterInputStream(new ByteArrayInputStream(PACKAGE)) {
          private boolean read;

          @Override
          public int read(byte[] buffer, int offset, int length) throws IOException {
            if (!read) {
              read = true;
              committedAtFirstRead.set(response.isCommitted());
            }
            return super.read(buffer, offset, length);
          }
        };

    writer.write(
        new ExtensionResult(
            ExtensionResponse.binary(ZIP), new BinaryContent("mission.zip", content)),
        response);

    assertThat(committedAtFirstRead).isTrue();
    assertThat(response.getContentAsByteArray()).isEqualTo(PACKAGE);
  }

  /** What the operation declares is what it answers, and what the API document says it answers. */
  @Test
  void aDownloadIsDocumentedAsBinaryContentOfTheMediaTypeItIsAnsweredWith() {
    var documented = writer.document(ExtensionResponse.binary(ZIP), _ -> new Content());

    assertThat(documented.getContent()).containsOnlyKeys(ZIP);
    assertThat(documented.getContent().get(ZIP).getSchema().getFormat()).isEqualTo("binary");
  }
}
