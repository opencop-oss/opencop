// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.api.general.technical.endpoint.connection.extension;

import com.opencop.core.api.general.ports.usecase.connection.extension.ExtensionResult;
import com.opencop.core.sdk.business.model.integration.connection.extension.BinaryContent;
import com.opencop.core.sdk.business.model.integration.connection.extension.ExtensionResponse;
import com.opencop.core.sdk.technical.http.AttachmentDisposition;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.StringSchema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Objects;
import java.util.function.Function;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.ObjectMapper;

/**
 * Writes what an extension operation answered, and documents the answer in the API document as it
 * writes it: no body, a JSON body answering a result or started work, or a download. Each kind's
 * answer and its documentation are defined together, so they cannot drift apart.
 */
public final class ExtensionResponseWriter {

  private static final String NO_SNIFF_HEADER = "X-Content-Type-Options";
  private static final String NO_SNIFF = "nosniff";
  private static final String CONTENT_SECURITY_POLICY_HEADER = "Content-Security-Policy";
  private static final String SANDBOX = "sandbox";
  private static final String NO_STORE = "no-store";
  private static final String BINARY_FORMAT = "binary";

  private final ObjectMapper mapper;

  public ExtensionResponseWriter(ObjectMapper mapper) {
    this.mapper = Objects.requireNonNull(mapper, "mapper");
  }

  /**
   * Writes the operation's answer.
   *
   * @return the answer for Spring to write, or null once the answer was written to the response
   */
  public ResponseEntity<Object> write(ExtensionResult result, HttpServletResponse response)
      throws IOException {
    return kind(result.response()).write(result.body(), response);
  }

  /**
   * The answer an operation declaring this response publishes.
   *
   * @param json the document's content for a JSON body of a type, the type's schema registered
   */
  public ApiResponse document(ExtensionResponse<?> response, Function<Class<?>, Content> json) {
    return kind(response).document(json);
  }

  private Kind kind(ExtensionResponse<?> response) {
    return switch (response) {
      case ExtensionResponse.None none -> new NoBody(none.status());
      case ExtensionResponse.Json<?> json -> new JsonBody(json);
      case ExtensionResponse.Binary binary -> new Download(binary.status(), binary.mediaType());
    };
  }

  /** How one response kind is written, and how it is documented. */
  private interface Kind {

    ResponseEntity<Object> write(Object body, HttpServletResponse response) throws IOException;

    ApiResponse document(Function<Class<?>, Content> json);
  }

  /** No body: the operation ran. */
  private record NoBody(int status) implements Kind {

    @Override
    public ResponseEntity<Object> write(Object body, HttpServletResponse response) {
      return ResponseEntity.status(status).build();
    }

    @Override
    public ApiResponse document(Function<Class<?>, Content> json) {
      return new ApiResponse().description("The operation ran");
    }
  }

  /**
   * A JSON body, serialized here rather than by Spring, which writes a string body as plain text
   * whatever the content type: every value, a string included, reaches the client as JSON.
   */
  private final class JsonBody implements Kind {

    private final ExtensionResponse.Json<?> response;

    private JsonBody(ExtensionResponse.Json<?> response) {
      this.response = response;
    }

    @Override
    public ResponseEntity<Object> write(Object body, HttpServletResponse servletResponse) {
      return ResponseEntity.status(response.status())
          .contentType(MediaType.APPLICATION_JSON)
          .body(mapper.writeValueAsBytes(body));
    }

    @Override
    public ApiResponse document(Function<Class<?>, Content> json) {
      return new ApiResponse()
          .description(
              response.status() == HttpStatus.ACCEPTED.value()
                  ? "The work the operation started"
                  : "The operation's result")
          .content(json.apply(response.type()));
    }
  }

  /**
   * Bytes copied to the response as they are read, so a large file never sits whole in memory. The
   * request holds its thread for the copy, which on virtual threads costs little.
   *
   * <p>The headers keep a browser from treating the bytes as anything but a download: an
   * attachment, never sniffed, sandboxed if opened, and never cached. They go out before the
   * content, so content failing part-way fails the request after them. No length is announced, so
   * the response is sent in chunks: a failure leaves it without its final chunk, which every client
   * reports as a failed transfer, whatever the server appends before dropping the connection.
   */
  private record Download(int status, String mediaType) implements Kind {

    @Override
    public ResponseEntity<Object> write(Object body, HttpServletResponse response)
        throws IOException {
      try (var binary = (BinaryContent) body) {
        response.setStatus(status);
        response.setContentType(mediaType);
        response.setHeader(
            HttpHeaders.CONTENT_DISPOSITION, AttachmentDisposition.of(binary.filename()));
        response.setHeader(NO_SNIFF_HEADER, NO_SNIFF);
        response.setHeader(CONTENT_SECURITY_POLICY_HEADER, SANDBOX);
        response.setHeader(HttpHeaders.CACHE_CONTROL, NO_STORE);
        response.flushBuffer();
        binary.content().transferTo(response.getOutputStream());
      }
      // Written already: a null entity tells Spring the response is handled.
      return null;
    }

    @Override
    public ApiResponse document(Function<Class<?>, Content> json) {
      return new ApiResponse()
          .description("The operation's content, as an attachment")
          .content(
              new Content()
                  .addMediaType(
                      mediaType,
                      // Named in full: Spring's media type is the one this class writes with.
                      new io.swagger.v3.oas.models.media.MediaType()
                          .schema(new StringSchema().format(BINARY_FORMAT))));
    }
  }
}
