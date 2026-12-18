// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.media;

import com.opencop.core.sdk.business.policy.media.ContentMediaIdPolicy;
import com.opencop.core.sdk.helper.media.ImageDimensions;
import com.opencop.core.sdk.helper.zip.KmzUtil;
import com.opencop.core.sdk.model.media.BundledIcon;
import com.opencop.core.sdk.model.media.BundledIcons;
import com.opencop.core.sdk.model.media.IconOwner;
import com.opencop.core.sdk.model.media.KeptMediaFile;
import com.opencop.core.sdk.model.media.MediaAttributes;
import com.opencop.core.sdk.model.media.MediaBlobKey;
import com.opencop.core.sdk.model.media.MediaContentType;
import com.opencop.core.sdk.model.media.MediaUsage;
import com.opencop.core.sdk.ports.gateway.media.ImportIcons;
import com.opencop.core.sdk.ports.gateway.media.KeptMediaFiles;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import com.opencop.core.sdk.technical.gateway.extractor.ZipSiphon;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Reads the images an imported zip bundles, such as a KMZ's, as icons, and keeps those its features
 * named: each in the media store and as media rows, under an id its image's SHA-256 names, so one
 * kept already, by this owner or another, is only linked to the layer or source it was imported
 * into. A zip is unzipped within the limits a KMZ, the only zip a mapper reads yet, is read within.
 */
public final class ZipImportIcons implements ImportIcons {

  /** The SQL type of the media ids a link writes. */
  private static final String UUID_TYPE = "uuid";

  /**
   * How many icons' images are uploaded at once: one after another, an archive of many new icons
   * held its whole batch, and every source on its partition, for minutes.
   */
  private static final int PARALLEL_UPLOADS = 16;

  private static final String KML_EXTENSION = ".kml";

  private final KeptMediaFiles keptFiles;
  private final JdbcTemplate jdbc;
  private final TransactionTemplate transactions;
  private final MediaStore mediaStore;

  public ZipImportIcons(
      KeptMediaFiles keptFiles,
      JdbcTemplate jdbc,
      TransactionTemplate transactions,
      MediaStore mediaStore) {
    this.keptFiles = Objects.requireNonNull(keptFiles, "keptFiles");
    this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
    this.transactions = Objects.requireNonNull(transactions, "transactions");
    this.mediaStore = Objects.requireNonNull(mediaStore, "mediaStore");
  }

  @Override
  public BundledIcons read(byte[] file) throws IOException {
    if (!ZipSiphon.isZip(file)) {
      return BundledIcons.none(file);
    }
    var siphoned =
        ZipSiphon.siphon(
            file,
            ZipSiphon.imagesOnly(),
            KmzUtil.MAX_ENTRIES,
            KmzUtil.MAX_INFLATED_BYTES,
            KmzUtil.ARCHIVE_LIMITS);
    var icons = siphoned.extractedByPath().values().stream().map(ZipImportIcons::bundled).toList();
    return new BundledIcons(siphoned.strippedZip(), icons, kmlDocuments(siphoned.keptPaths()));
  }

  /**
   * The archive's KML documents, in its order: an href is relative to the document naming it, so
   * another entry, such as a README beside the images, must not decide which image it names.
   */
  private static List<String> kmlDocuments(List<String> paths) {
    return paths.stream()
        .filter(path -> path.toLowerCase(Locale.ROOT).endsWith(KML_EXTENSION))
        .toList();
  }

  /**
   * Keeps each icon not kept already, then links every one to its owner, in a few statements
   * whatever their number: their images are uploaded first, a few at a time, then their rows
   * written in one transaction. A try the media store failed part-way writes no row, and the next
   * try uploads them all again: the same day, under the same keys.
   */
  @Override
  public int keep(List<BundledIcon> icons, IconOwner owner) {
    if (icons.isEmpty()) {
      return 0;
    }
    var byId = new LinkedHashMap<UUID, BundledIcon>();
    icons.forEach(icon -> byId.putIfAbsent(icon.mediaId(), icon));
    var keptAlready = keptFiles.keptAmong(byId.keySet());
    var fresh =
        byId.values().stream().filter(icon -> !keptAlready.contains(icon.mediaId())).toList();
    var kept = new ArrayList<KeptMediaFile>(fresh.size());
    for (var icon : fresh) {
      kept.add(keptFile(icon, MediaBlobKey.generate(icon.mediaId(), icon.path())));
    }
    uploadAll(fresh, kept);
    if (!kept.isEmpty()) {
      transactions.executeWithoutResult(_ -> keptFiles.keep(kept, MediaUsage.IMPORT_ICON));
    }
    link(byId.keySet(), owner);
    return fresh.size();
  }

  /** An image read as an icon. */
  private static BundledIcon bundled(ZipSiphon.ZipAsset image) {
    var dimensions = ImageDimensions.read(image.bytes());
    return new BundledIcon(
        image.path(),
        ContentMediaIdPolicy.iconId(sha256(image.bytes())),
        image.contentType(),
        image.bytes(),
        dimensions == null ? null : dimensions[0],
        dimensions == null ? null : dimensions[1]);
  }

  /**
   * Uploads each icon's image under the key its row records, a few at a time. Every upload ends
   * before the rows are written; one failing stops those not started and fails the keep.
   */
  private void uploadAll(List<BundledIcon> icons, List<KeptMediaFile> kept) {
    if (icons.isEmpty()) {
      return;
    }
    try (var uploads = Executors.newFixedThreadPool(Math.min(icons.size(), PARALLEL_UPLOADS))) {
      var pending = new ArrayList<Future<?>>(icons.size());
      for (var index = 0; index < icons.size(); index++) {
        var icon = icons.get(index);
        var blobKey = kept.get(index).blobKey();
        pending.add(uploads.submit(() -> upload(blobKey, icon)));
      }
      for (var upload : pending) {
        awaitUpload(upload, uploads);
      }
    }
  }

  private static void awaitUpload(Future<?> upload, ExecutorService uploads) {
    try {
      upload.get();
    } catch (ExecutionException failed) {
      uploads.shutdownNow();
      if (failed.getCause() instanceof UncheckedIOException storeFailed) {
        throw storeFailed;
      }
      throw new UncheckedIOException(new IOException("An icon upload failed", failed.getCause()));
    } catch (InterruptedException interrupted) {
      uploads.shutdownNow();
      Thread.currentThread().interrupt();
      throw new UncheckedIOException(
          new IOException("Interrupted while uploading icons", interrupted));
    }
  }

  /** A store that fails to take the icon fails the keep, to be tried again. */
  private void upload(String blobKey, BundledIcon icon) {
    try {
      mediaStore.upload(
          blobKey,
          new ByteArrayInputStream(icon.bytes()),
          icon.bytes().length,
          icon.contentType(),
          icon.mediaId());
    } catch (RuntimeException storeFailed) {
      throw new UncheckedIOException(
          new IOException("The media store did not take icon " + icon.mediaId(), storeFailed));
    }
  }

  /** The icon's media rows: an image, of the size it was read at when it could be. */
  private static KeptMediaFile keptFile(BundledIcon icon, String blobKey) {
    return new KeptMediaFile(
        icon.mediaId(),
        blobKey,
        icon.path(),
        MediaContentType.IMAGE,
        icon.bytes().length,
        icon.contentType(),
        icon.widthPx() == null ? null : new MediaAttributes.Image(icon.widthPx(), icon.heightPx()));
  }

  private void link(Collection<UUID> mediaIds, IconOwner owner) {
    var sql =
        switch (owner) {
          case IconOwner.Layer _ ->
              "INSERT INTO layer_media (layer_id, media_id) SELECT ?, unnest(?::uuid[])"
                  + " ON CONFLICT DO NOTHING";
          case IconOwner.Source _ ->
              "INSERT INTO source_media (source_id, media_id) SELECT ?, unnest(?::uuid[])"
                  + " ON CONFLICT DO NOTHING";
        };
    jdbc.update(
        connection -> {
          var statement = connection.prepareStatement(sql);
          statement.setObject(1, owner.id());
          statement.setArray(2, connection.createArrayOf(UUID_TYPE, mediaIds.toArray()));
          return statement;
        });
  }

  /**
   * The icon the image is, whoever imported it: one per image. Its owners are links, so another
   * layer or source holding it leaves its id as it is.
   */
  private static String sha256(byte[] bytes) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    } catch (NoSuchAlgorithmException missing) {
      throw new IllegalStateException("Every Java platform provides SHA-256", missing);
    }
  }
}
