// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.media.azure;

import com.azure.storage.blob.BlobContainerClient;
import com.azure.storage.blob.BlobServiceClient;
import com.azure.storage.blob.models.BlobCorsRule;
import com.azure.storage.blob.models.BlobHttpHeaders;
import com.azure.storage.blob.models.BlobStorageException;
import com.azure.storage.blob.models.ParallelTransferOptions;
import com.azure.storage.blob.options.BlobParallelUploadOptions;
import com.azure.storage.blob.sas.BlobSasPermission;
import com.azure.storage.blob.sas.BlobServiceSasSignatureValues;
import com.opencop.core.sdk.model.media.MediaDelivery;
import com.opencop.core.sdk.ports.exception.GlobalOpenCopException;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import com.opencop.core.sdk.technical.gateway.blob.azure.AzureReadLinkSigner;
import com.opencop.core.sdk.technical.gateway.blob.azure.PublicBlobUrlRewriter;
import com.opencop.core.sdk.technical.http.AttachmentDisposition;
import java.io.InputStream;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;

/**
 * Azure Blob Storage implementation of {@link MediaStore}. Generates read-only and create-only SAS
 * URLs and handles media upload/delete.
 *
 * <p>Shares the same {@link BlobServiceClient} as {@link
 * com.opencop.core.sdk.technical.gateway.blob.azure.AzureBlobStorageClient} (wired in {@link
 * com.opencop.core.sdk.technical.gateway.blob.azure.AzureClientSpringConfig}), but operates on a
 * separate container ({@code opencop-media}) and produces read-only URLs rather than server-side
 * byte streams; disposition and URL lifetime follow the requested {@link MediaDelivery}.
 *
 * <p>If media serving moves to a CDN, this class would be replaced by a CDN-aware adapter (e.g.,
 * returning signed CDN URLs) without affecting BlobClient or its consumers.
 */
public class AzureBlobMediaStore implements MediaStore {

  private static final Logger log = LoggerFactory.getLogger(AzureBlobMediaStore.class);

  /** Rendered where it is linked from rather than offered as a download. */
  private static final String INLINE = "inline";

  /** Long enough to start a large upload on a slow link; Azure only checks expiry at the start. */
  private static final Duration UPLOAD_LINK_TTL = Duration.ofMinutes(15);

  private final BlobServiceClient blobServiceClient;
  private final String containerName;
  private final int sasExpiryMinutes;
  private final int playbackSasExpiryMinutes;
  private final String internalEndpoint;
  private final String publicEndpoint;
  private final AzureReadLinkSigner links;
  private final Clock clock;

  public AzureBlobMediaStore(
      BlobServiceClient blobServiceClient,
      String containerName,
      int sasExpiryMinutes,
      int playbackSasExpiryMinutes,
      String internalEndpoint,
      String publicEndpoint,
      Clock clock) {
    this.blobServiceClient = blobServiceClient;
    this.containerName = containerName;
    this.sasExpiryMinutes = sasExpiryMinutes;
    this.playbackSasExpiryMinutes = playbackSasExpiryMinutes;
    this.internalEndpoint = internalEndpoint;
    this.publicEndpoint = publicEndpoint;
    this.links = new AzureReadLinkSigner(internalEndpoint, publicEndpoint);
    this.clock = clock;

    BlobContainerClient containerClient = blobServiceClient.getBlobContainerClient(containerName);
    // Guards against TOCTOU when there are multiple replicas. See detailed comment in
    // AzureBlobStorageClient
    containerClient.createIfNotExists();
    log.info(
        "Media store initialized for container '{}' (SAS expiry: {} min, playback: {} min)",
        containerName,
        sasExpiryMinutes,
        playbackSasExpiryMinutes);
  }

  /**
   * Adds a Blob service CORS rule letting these origins {@code PUT} uploads straight to storage,
   * unless one already does. Existing rules are kept. A failure is logged, not thrown: the app
   * runs, only browser uploads fail.
   */
  public void allowBrowserUploadsFrom(List<String> origins) {
    if (origins.isEmpty()) return;
    var allowedOrigins = String.join(",", origins);
    try {
      var properties = blobServiceClient.getProperties();
      var rules = new ArrayList<>(Objects.requireNonNullElse(properties.getCors(), List.of()));
      var present =
          rules.stream()
              .anyMatch(
                  r ->
                      allowedOrigins.equals(r.getAllowedOrigins())
                          && r.getAllowedMethods().contains("PUT"));
      if (present) return;
      rules.add(
          new BlobCorsRule()
              .setAllowedOrigins(allowedOrigins)
              .setAllowedMethods("PUT,GET,HEAD")
              .setAllowedHeaders("x-ms-blob-type,content-type")
              .setExposedHeaders("etag")
              .setMaxAgeInSeconds(600));
      blobServiceClient.setProperties(properties.setCors(rules));
      log.info("Allowed browser uploads to blob storage from {}", allowedOrigins);
    } catch (RuntimeException e) {
      log.warn("Could not allow browser uploads from {}: {}", allowedOrigins, e.getMessage());
    }
  }

  @Override
  public String resolve(String blobKey, MediaDelivery delivery) {
    var ttlMinutes = delivery.playback() ? playbackSasExpiryMinutes : sasExpiryMinutes;
    var disposition =
        delivery.download() ? AttachmentDisposition.of(downloadName(delivery)) : INLINE;
    return links.sign(
        blobServiceClient.getBlobContainerClient(containerName).getBlobClient(blobKey),
        stableExpiry(ttlMinutes),
        disposition,
        delivery.contentType());
  }

  /** {@link AttachmentDisposition#of} needs a name; records without one download as "download". */
  private static String downloadName(MediaDelivery delivery) {
    var name = delivery.filename();
    return name == null || name.isBlank() ? "download" : name;
  }

  /**
   * Expiry snapped to half-TTL buckets, so resolves within a bucket mint an identical URL with at
   * least half its TTL left.
   */
  OffsetDateTime stableExpiry(int ttlMinutes) {
    var ttl = Duration.ofMinutes(ttlMinutes);
    var bucketSeconds = Math.max(1, ttl.dividedBy(2).toSeconds());
    var nowSeconds = clock.instant().getEpochSecond();
    var bucketStart = Instant.ofEpochSecond(nowSeconds - Math.floorMod(nowSeconds, bucketSeconds));
    return OffsetDateTime.ofInstant(bucketStart.plus(ttl), ZoneOffset.UTC);
  }

  @Override
  public String signUpload(String blobKey) {
    var blob = blobServiceClient.getBlobContainerClient(containerName).getBlobClient(blobKey);
    var values =
        new BlobServiceSasSignatureValues(
            OffsetDateTime.now(clock).plus(UPLOAD_LINK_TTL),
            new BlobSasPermission().setCreatePermission(true));
    var url = PublicBlobUrlRewriter.rewrite(blob.getBlobUrl(), internalEndpoint, publicEndpoint);
    return url + "?" + blob.generateSas(values);
  }

  @Override
  public void upload(
      String blobKey, InputStream data, long size, String contentType, UUID mediaId) {
    var blobClient = blobServiceClient.getBlobContainerClient(containerName).getBlobClient(blobKey);

    var headers = new BlobHttpHeaders().setContentType(contentType);
    var options =
        new BlobParallelUploadOptions(data, size)
            .setHeaders(headers)
            .setMetadata(Map.of("media_id", mediaId.toString()))
            .setParallelTransferOptions(boundedTransfer());

    blobClient.uploadWithResponse(options, null, null);
    log.info("Uploaded media blob: {}", blobKey);
  }

  /**
   * Streams uploads in 8 MiB blocks. The SDK default buffers any stream under 256 MiB entirely in
   * heap to send it as one request, so each large attachment cost more than its own size in memory.
   */
  static ParallelTransferOptions boundedTransfer() {
    var blockSize = 8L * 1_024 * 1_024;
    return new ParallelTransferOptions()
        .setBlockSizeLong(blockSize)
        .setMaxSingleUploadSizeLong(blockSize)
        .setMaxConcurrency(2);
  }

  @Override
  public byte[] download(String blobKey) {
    var blobClient = blobServiceClient.getBlobContainerClient(containerName).getBlobClient(blobKey);
    try {
      return blobClient.downloadContent().toBytes();
    } catch (BlobStorageException e) {
      if (e.getStatusCode() == 404) {
        throw new GlobalOpenCopException("Blob not found: " + blobKey, HttpStatus.NOT_FOUND);
      }
      throw e;
    }
  }

  @Override
  public void delete(String blobKey) {
    try {
      blobServiceClient
          .getBlobContainerClient(containerName)
          .getBlobClient(blobKey)
          .deleteIfExists();
      log.info("Deleted media blob: {}", blobKey);
    } catch (Exception e) {
      log.warn("Failed to delete media blob {}: {}", blobKey, e.getMessage());
    }
  }
}
