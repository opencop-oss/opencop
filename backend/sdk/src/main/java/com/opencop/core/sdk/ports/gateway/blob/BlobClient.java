// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.ports.gateway.blob;

import java.io.InputStream;
import java.net.URI;
import java.time.Duration;
import java.util.List;

public interface BlobClient {

  void upload(String path, InputStream content);

  InputStream download(String path);

  void move(String sourcePath, String targetPath) throws CloudStorageException;

  void delete(String path);

  void deleteFolder(String folderPrefix);

  boolean exists(String path);

  List<String> listFolderContent(String basePath);

  /**
   * A link that reads the blob, and nothing else, without credentials until it expires, answered as
   * an attachment offered under the filename: for a caller to download it from storage directly.
   */
  URI readLink(String path, String filename, Duration validFor);
}
