// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.blob.azure;

import static org.assertj.core.api.Assertions.assertThat;

import com.azure.storage.blob.BlobClient;
import com.azure.storage.blob.BlobClientBuilder;
import com.azure.storage.common.StorageSharedKeyCredential;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class AzureReadLinkSignerTest {

  private static final String INTERNAL_ENDPOINT = "http://azurite:10000/devstoreaccount1";
  private static final String PUBLIC_ENDPOINT = "https://storage.example.test/devstoreaccount1";

  /** Azurite's published development account key: it signs, and opens nothing real. */
  private static final String DEVELOPMENT_KEY =
      "Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==";

  private static final OffsetDateTime EXPIRES_AT =
      OffsetDateTime.of(2026, 11, 5, 12, 5, 0, 0, ZoneOffset.UTC);

  private final AzureReadLinkSigner signer =
      new AzureReadLinkSigner(INTERNAL_ENDPOINT, PUBLIC_ENDPOINT);

  @Test
  void signsAReadOnlyLinkToTheOneBlobOnThePublicEndpointUntilItExpires() {
    var link =
        URI.create(
            signer.sign(blob("connection-files/source/file"), EXPIRES_AT, "attachment", null));

    assertThat(link.toString()).startsWith(PUBLIC_ENDPOINT + "/");
    assertThat(link.getPath())
        .isEqualTo("/devstoreaccount1/opencop-common/connection-files/source/file");
    var query = query(link);
    assertThat(query)
        .containsEntry("sp", "r")
        .containsEntry("sr", "b")
        .containsEntry("se", "2026-11-05T12:05:00Z")
        .containsEntry("rscd", "attachment")
        .containsKey("sig")
        .doesNotContainKey("rsct");
  }

  @Test
  void answersWithTheContentTypeWhenOneIsGiven() {
    var link =
        URI.create(
            signer.sign(
                blob("exports/layer.geojson"),
                EXPIRES_AT,
                "attachment; filename=\"layer.geojson\"",
                "application/geo+json"));

    assertThat(query(link))
        .containsEntry("rsct", "application/geo+json")
        .containsEntry("rscd", "attachment; filename=\"layer.geojson\"");
  }

  private static BlobClient blob(String path) {
    return new BlobClientBuilder()
        .endpoint(INTERNAL_ENDPOINT)
        .credential(new StorageSharedKeyCredential("devstoreaccount1", DEVELOPMENT_KEY))
        .containerName("opencop-common")
        .blobName(path)
        .buildClient();
  }

  private static Map<String, String> query(URI link) {
    return Arrays.stream(link.getRawQuery().split("&"))
        .map(pair -> pair.split("=", 2))
        .collect(
            Collectors.toMap(
                pair -> pair[0], pair -> URLDecoder.decode(pair[1], StandardCharsets.UTF_8)));
  }
}
