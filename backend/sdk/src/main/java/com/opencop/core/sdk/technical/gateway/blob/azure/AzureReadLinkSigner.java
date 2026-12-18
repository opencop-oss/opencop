// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.blob.azure;

import com.azure.storage.blob.BlobClient;
import com.azure.storage.blob.sas.BlobSasPermission;
import com.azure.storage.blob.sas.BlobServiceSasSignatureValues;
import java.time.OffsetDateTime;

/**
 * Signs links that read one blob, and nothing else, without credentials until they expire: a SAS
 * made with the storage account's key, on the endpoint callers reach storage on, which can differ
 * from the one OpenCOP uses.
 */
public final class AzureReadLinkSigner {

  private final String internalEndpoint;
  private final String publicEndpoint;

  /**
   * @param internalEndpoint the storage endpoint OpenCOP reaches
   * @param publicEndpoint the endpoint callers reach storage on, when it differs; may be blank
   */
  public AzureReadLinkSigner(String internalEndpoint, String publicEndpoint) {
    this.internalEndpoint = internalEndpoint;
    this.publicEndpoint = publicEndpoint;
  }

  /**
   * A link reading the blob until it expires, answered with that Content-Disposition, and that
   * Content-Type unless it is null, whatever the blob was stored with.
   */
  public String sign(
      BlobClient blob, OffsetDateTime expiresAt, String contentDisposition, String contentType) {
    var values =
        new BlobServiceSasSignatureValues(
                expiresAt, new BlobSasPermission().setReadPermission(true))
            .setContentDisposition(contentDisposition);
    if (contentType != null) {
      values.setContentType(contentType);
    }
    var url = PublicBlobUrlRewriter.rewrite(blob.getBlobUrl(), internalEndpoint, publicEndpoint);
    return url + "?" + blob.generateSas(values);
  }
}
