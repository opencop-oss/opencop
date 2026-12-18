// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.media.azure;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.azure.storage.blob.BlobClientBuilder;
import com.azure.storage.blob.BlobContainerClient;
import com.azure.storage.blob.BlobServiceClient;
import com.azure.storage.blob.models.BlobCorsRule;
import com.azure.storage.blob.models.BlobServiceProperties;
import com.azure.storage.blob.options.BlobParallelUploadOptions;
import com.azure.storage.blob.sas.BlobServiceSasSignatureValues;
import com.azure.storage.common.StorageSharedKeyCredential;
import com.opencop.core.sdk.model.media.MediaDelivery;
import java.io.ByteArrayInputStream;
import java.net.URLDecoder;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class AzureBlobMediaStoreTest {

  private static final String CONTAINER_NAME = "opencop-media";
  private static final String BLOB_KEY = "media/2026/03/23/file.png";
  private static final int SAS_EXPIRY_MINUTES = 60;
  private static final String INTERNAL_ENDPOINT = "http://azurite:10000/devstoreaccount1";
  private static final String PUBLIC_ENDPOINT = "http://localhost:10000/devstoreaccount1";
  private static final String BLOB_URL = INTERNAL_ENDPOINT + "/" + CONTAINER_NAME + "/" + BLOB_KEY;
  private static final String SAS_TOKEN = "sig=abc123";

  private BlobServiceClient blobServiceClient;
  private BlobContainerClient containerClient;
  private com.azure.storage.blob.BlobClient blobClient;

  @BeforeEach
  void setUp() {
    blobServiceClient = mock(BlobServiceClient.class);
    containerClient = mock(BlobContainerClient.class);
    blobClient = mock(com.azure.storage.blob.BlobClient.class);

    when(blobServiceClient.getBlobContainerClient(CONTAINER_NAME)).thenReturn(containerClient);
    when(containerClient.getBlobClient(BLOB_KEY)).thenReturn(blobClient);
    when(blobClient.generateSas(any(BlobServiceSasSignatureValues.class))).thenReturn(SAS_TOKEN);
  }

  @Test
  void resolve_publicEndpointBlank_returnsOriginalUrl() {
    when(blobClient.getBlobUrl()).thenReturn(BLOB_URL);

    var mediaStore = store("  ");

    var resolvedUrl = mediaStore.resolve(BLOB_KEY, new MediaDelivery(false, null, false, null));

    assertEquals(BLOB_URL + "?" + SAS_TOKEN, resolvedUrl);
  }

  @Test
  void resolve_matchingInternalPrefix_rewritesToPublicEndpoint() {
    when(blobClient.getBlobUrl()).thenReturn(BLOB_URL);

    var mediaStore = store(PUBLIC_ENDPOINT);

    var resolvedUrl = mediaStore.resolve(BLOB_KEY, new MediaDelivery(false, null, false, null));

    assertEquals(
        PUBLIC_ENDPOINT + "/" + CONTAINER_NAME + "/" + BLOB_KEY + "?" + SAS_TOKEN, resolvedUrl);
  }

  @Test
  void resolve_internalPrefixMismatch_returnsOriginalUrl() {
    var nonMatchingBlobUrl =
        "http://other-host:10000/devstoreaccount1/" + CONTAINER_NAME + "/" + BLOB_KEY;
    when(blobClient.getBlobUrl()).thenReturn(nonMatchingBlobUrl);

    var mediaStore = store(PUBLIC_ENDPOINT);

    var resolvedUrl = mediaStore.resolve(BLOB_KEY, new MediaDelivery(false, null, false, null));

    assertEquals(nonMatchingBlobUrl + "?" + SAS_TOKEN, resolvedUrl);
  }

  private AzureBlobMediaStore store(String publicEndpoint) {
    return new AzureBlobMediaStore(
        blobServiceClient,
        CONTAINER_NAME,
        SAS_EXPIRY_MINUTES,
        120,
        INTERNAL_ENDPOINT,
        publicEndpoint,
        Clock.systemUTC());
  }

  @Test
  void upload_streamsInBoundedBlocksInsteadOfBufferingTheWholeFile() {
    var mediaStore = store(PUBLIC_ENDPOINT);

    mediaStore.upload(
        BLOB_KEY, new ByteArrayInputStream(new byte[] {1}), 1, "video/mp4", UUID.randomUUID());

    var captor = ArgumentCaptor.forClass(BlobParallelUploadOptions.class);
    verify(blobClient).uploadWithResponse(captor.capture(), any(), any());
    var transfer = captor.getValue().getParallelTransferOptions();
    assertEquals(8L * 1_024 * 1_024, transfer.getMaxSingleUploadSizeLong());
    assertEquals(8L * 1_024 * 1_024, transfer.getBlockSizeLong());
  }

  /** Azurite's published dev-account key; signing is offline, so no emulator is needed. */
  private static final String DEV_ACCOUNT_KEY =
      "Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==";

  private static final Instant NOW = Instant.parse("2026-11-03T10:02:00Z");

  /** A store whose blob client really signs SAS tokens, frozen at the given instant. */
  private AzureBlobMediaStore signingStore(Instant at) {
    var realBlobClient =
        new BlobClientBuilder()
            .endpoint(INTERNAL_ENDPOINT)
            .containerName(CONTAINER_NAME)
            .blobName(BLOB_KEY)
            .credential(new StorageSharedKeyCredential("devstoreaccount1", DEV_ACCOUNT_KEY))
            .buildClient();
    when(containerClient.getBlobClient(BLOB_KEY)).thenReturn(realBlobClient);
    return new AzureBlobMediaStore(
        blobServiceClient,
        CONTAINER_NAME,
        10,
        120,
        INTERNAL_ENDPOINT,
        PUBLIC_ENDPOINT,
        Clock.fixed(at, ZoneOffset.UTC));
  }

  @Test
  void resolve_withinOneBucket_returnsIdenticalUrl() {
    var first = signingStore(NOW).resolve(BLOB_KEY, new MediaDelivery(false, null, false, null));
    var aFewMinutesLater =
        signingStore(NOW.plusSeconds(150))
            .resolve(BLOB_KEY, new MediaDelivery(false, null, false, null));

    assertEquals(first, aFewMinutesLater);
  }

  @Test
  void resolve_inNextBucket_returnsNewUrl() {
    var first = signingStore(NOW).resolve(BLOB_KEY, new MediaDelivery(false, null, false, null));
    var nextBucket =
        signingStore(NOW.plusSeconds(5 * 60))
            .resolve(BLOB_KEY, new MediaDelivery(false, null, false, null));

    assertNotEquals(first, nextBucket);
  }

  @Test
  void stableExpiry_alwaysLeavesAtLeastHalfTheTtl() {
    var store = signingStore(NOW);

    var expiry = store.stableExpiry(10).toInstant();

    assertTrue(!expiry.isBefore(NOW.plusSeconds(5 * 60)), () -> "expiry " + expiry);
    assertTrue(!expiry.isAfter(NOW.plusSeconds(10 * 60)), () -> "expiry " + expiry);
  }

  @Test
  void resolve_playback_usesTheLongerTtl() {
    var url = signingStore(NOW).resolve(BLOB_KEY, new MediaDelivery(false, "clip.mp4", true, null));

    // NOW is 10:02; 120-minute TTL snaps to the 10:00 hour bucket → expires 12:00.
    assertTrue(url.contains("se=2026-11-03T12%3A00%3A00Z"), url);
  }

  @Test
  void resolve_download_setsAttachmentDispositionWithFilename() {
    var url =
        signingStore(NOW).resolve(BLOB_KEY, new MediaDelivery(true, "report.docx", false, null));

    var disposition = URLDecoder.decode(url.replaceAll(".*rscd=([^&]*).*", "$1"), UTF_8);
    assertTrue(disposition.startsWith("attachment;"), disposition);
    assertTrue(disposition.contains("report.docx"), disposition);
  }

  @Test
  void signUpload_grantsCreateOnly_onThePublicEndpoint() {
    var url = signingStore(NOW).signUpload(BLOB_KEY);

    assertTrue(url.startsWith(PUBLIC_ENDPOINT + "/" + CONTAINER_NAME + "/"), url);
    assertTrue(url.contains("sp=c&"), url);
    // NOW is 10:02; the link lives 15 minutes.
    assertTrue(url.contains("se=2026-11-03T10%3A17%3A00Z"), url);
  }

  @Test
  void allowBrowserUploadsFrom_addsAPutRuleAndKeepsExistingOnes() {
    var existing = new BlobCorsRule().setAllowedOrigins("https://other").setAllowedMethods("GET");
    var properties = new BlobServiceProperties().setCors(new ArrayList<>(List.of(existing)));
    when(blobServiceClient.getProperties()).thenReturn(properties);

    store(PUBLIC_ENDPOINT).allowBrowserUploadsFrom(List.of("http://localhost:3000"));

    var saved = ArgumentCaptor.forClass(BlobServiceProperties.class);
    verify(blobServiceClient).setProperties(saved.capture());
    var rules = saved.getValue().getCors();
    assertEquals(2, rules.size());
    assertEquals("http://localhost:3000", rules.get(1).getAllowedOrigins());
    assertTrue(rules.get(1).getAllowedMethods().contains("PUT"));
  }

  @Test
  void allowBrowserUploadsFrom_ruleAlreadyPresent_leavesTheAccountAlone() {
    var rule =
        new BlobCorsRule().setAllowedOrigins("http://localhost:3000").setAllowedMethods("PUT,GET");
    when(blobServiceClient.getProperties())
        .thenReturn(new BlobServiceProperties().setCors(List.of(rule)));

    store(PUBLIC_ENDPOINT).allowBrowserUploadsFrom(List.of("http://localhost:3000"));

    verify(blobServiceClient, never()).setProperties(any());
  }

  @Test
  void allowBrowserUploadsFrom_noOrigins_doesNothing() {
    store(PUBLIC_ENDPOINT).allowBrowserUploadsFrom(List.of());

    verify(blobServiceClient, never()).getProperties();
  }

  @Test
  void resolve_withContentType_servesThatTypeWhateverTheUploaderStored() {
    var url =
        signingStore(NOW)
            .resolve(BLOB_KEY, new MediaDelivery(false, "brief.pdf", false, "application/pdf"));

    assertTrue(url.contains("rsct=application%2Fpdf"), url);
  }

  @Test
  void resolve_withoutContentType_leavesTheStoredOne() {
    var url = signingStore(NOW).resolve(BLOB_KEY, new MediaDelivery(false, null, false, null));

    assertTrue(!url.contains("rsct="), url);
  }

  @Test
  void resolve_inline_setsInlineDisposition() {
    var url = signingStore(NOW).resolve(BLOB_KEY, new MediaDelivery(false, null, false, null));

    assertTrue(url.contains("rscd=inline"), url);
  }
}
