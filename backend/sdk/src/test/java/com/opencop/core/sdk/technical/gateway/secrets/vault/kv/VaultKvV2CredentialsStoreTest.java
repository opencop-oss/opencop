// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.secrets.vault.kv;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.opencop.core.sdk.ports.gateway.secrets.SecretReadException;
import com.opencop.core.sdk.ports.gateway.secrets.SecretReadException.Failure;
import com.opencop.core.sdk.ports.gateway.secrets.SecretStore;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import tools.jackson.databind.json.JsonMapper;

@ExtendWith(OutputCaptureExtension.class)
class VaultKvV2CredentialsStoreTest {
  private static final String REF = "test/document";
  private static final String TOKEN = "synthetic-vault-auth-secret";
  private static final String BODY = "synthetic-response-secret";
  private HttpServer server;
  private Path tokenFile;
  private SecretStore store;

  @BeforeEach
  void setUp(@TempDir Path directory) throws IOException {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    tokenFile = Files.writeString(directory.resolve("agent-token"), TOKEN);
    var props =
        new VaultSecretsProperties(
            "http://127.0.0.1:" + server.getAddress().getPort(), "kv", tokenFile.toString());
    store = new VaultKvV2CredentialsStore(props, JsonMapper.shared());
    server.start();
  }

  @AfterEach
  void tearDown() {
    server.stop(0);
  }

  private void respond(int status, String body) {
    server.createContext(
        "/v1/kv/data/" + REF,
        exchange -> {
          try (exchange) {
            if (!TOKEN.equals(exchange.getRequestHeaders().getFirst("X-Vault-Token"))) {
              exchange.sendResponseHeaders(403, -1);
              return;
            }
            var bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
          }
        });
  }

  @Test
  void returnsPresentFields() {
    respond(200, "{\"data\":{\"data\":{\"field\":\"value\"}}}");
    assertThat(store.readConfirmed(REF)).contains(Map.of("field", "value"));
  }

  @Test
  void returnsPresentEmptyDocument() {
    respond(200, "{\"data\":{\"data\":{}}}");
    assertThat(store.readConfirmed(REF)).contains(Map.of());
  }

  @Test
  void onlyNotFoundConfirmsAbsence() {
    respond(404, BODY);
    assertThat(store.readConfirmed(REF)).isEmpty();
    assertThat(store.read(REF)).isEmpty();
  }

  @Test
  void ordinaryReadRetainsItsEmptyMapFallback() {
    respond(200, "{}");
    assertThat(store.read(REF)).isEmpty();
    assertThat(assertFailure(Failure.UNEXPECTED_RESPONSE).httpStatus()).hasValue(200);
  }

  @ParameterizedTest
  @CsvSource({
    "403,ACCESS_DENIED",
    "503,SERVER_ERROR",
    "429,UNEXPECTED_RESPONSE",
    "401,UNEXPECTED_RESPONSE",
    "201,UNEXPECTED_RESPONSE",
    "200,UNEXPECTED_RESPONSE"
  })
  void reportsOnlyCategoryAndStatus(int code, Failure reason, CapturedOutput output) {
    respond(code, BODY);
    assertThat(assertFailure(reason).httpStatus()).hasValue(code);
    assertThat(output).doesNotContain(TOKEN, BODY);
  }

  @ParameterizedTest
  @ValueSource(booleans = {true, false})
  void tokenNotReady(boolean missing) throws IOException {
    if (missing) {
      Files.delete(tokenFile);
    } else {
      Files.writeString(tokenFile, "  ");
    }
    assertThat(assertFailure(Failure.TOKEN_NOT_READY).httpStatus()).isEmpty();
  }

  @Test
  void unreadableTokenFileFailsWithoutRetryDetails() throws IOException {
    Files.delete(tokenFile);
    Files.createDirectory(tokenFile);
    assertThat(assertFailure(Failure.TOKEN_FILE_ERROR).httpStatus()).isEmpty();
  }

  @Test
  void connectionRefusedHasNoHttpStatus() {
    server.stop(0);
    assertThat(assertFailure(Failure.TRANSPORT).httpStatus()).isEmpty();
  }

  private SecretReadException assertFailure(Failure failure) {
    var error = assertThrows(SecretReadException.class, () -> store.readConfirmed(REF));
    assertThat(error).hasNoCause().hasMessageNotContainingAny(TOKEN, BODY);
    assertThat(error.failure()).isEqualTo(failure);
    return error;
  }
}
