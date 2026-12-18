// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.MAPPER_ID;

import com.opencop.core.sdk.business.policy.mapping.MappedObjectIdPolicy;
import com.opencop.core.sdk.model.dataimport.ImportEnvelope;
import com.opencop.core.sdk.model.mapper.BundledMappers;
import com.opencop.core.sdk.model.media.BundledIcon;
import com.opencop.core.sdk.model.media.BundledIcons;
import com.opencop.core.sdk.model.media.IconOwner;
import com.opencop.core.sdk.ports.gateway.blob.BlobClient;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.DecodedMappingResult;
import com.opencop.core.sdk.ports.gateway.media.ImportIcons;
import com.opencop.core.sdk.technical.gateway.mapping.ingress.EventDecoderRegistry;
import com.opencop.core.sdk.technical.mapper.MappingProperties;
import com.opencop.processor.business.policy.event.ImportedIconsPolicy;
import com.opencop.processor.ports.business.usecase.event.ImportBlobAccessException;
import com.opencop.processor.ports.business.usecase.event.MissingHeaderException;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.ObjectMapper;

/**
 * Maps a file imported into a layer, or into a connection's own source, from the envelope its raw
 * record carries: reads the file from where it is kept, reads a KMZ's images as icons, maps it, and
 * keeps the icons its features point at. A file that is gone fails its own record; a store that
 * fails fails it as the store's failure, to replay once the store is back.
 */
public final class ImportedFileMapping {

  private static final Logger log = LoggerFactory.getLogger(ImportedFileMapping.class);

  private static final int MAX_SUMMARIZED_ERROR_LENGTH = 300;

  private final EventDecoderRegistry registry;
  private final ObjectMapper objectMapper;
  private final BlobClient blobClient;
  private final ImportIcons importIcons;

  public ImportedFileMapping(
      EventDecoderRegistry registry,
      ObjectMapper objectMapper,
      BlobClient blobClient,
      ImportIcons importIcons) {
    this.registry = Objects.requireNonNull(registry, "registry");
    this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    this.blobClient = Objects.requireNonNull(blobClient, "blobClient");
    this.importIcons = Objects.requireNonNull(importIcons, "importIcons");
  }

  /**
   * Maps the file the record's envelope names with the mapper its header names. A KMZ's images are
   * read as its owner's icons before it is mapped, so its mapper points its features at where Core
   * serves those they use; only the icons they point at are kept, before the batch publishes them.
   * A file its mapper refuses, or fails to map, keeps none. Only the KML and KMZ mapper reads an
   * archive's images: any other gets its file as it came.
   *
   * @param iconOwner the layer or source the file is imported into
   * @return the file's features, mapped as the record its import and the file name
   */
  public DecodedMappingResult map(
      ConsumerRecord<String, byte[]> message,
      UUID objectId,
      UUID mapperId,
      MappingProperties props,
      IconOwner iconOwner)
      throws Exception {
    if (mapperId == null) {
      throw new MissingHeaderException(MAPPER_ID.getName());
    }
    var importEnvelope = objectMapper.readValue(message.value(), ImportEnvelope.class);
    var readStarted = System.nanoTime();
    byte[] payload = downloadImportBlob(importEnvelope);
    var bundled =
        BundledMappers.KML_KMZ.equals(mapperId)
            ? readIcons(payload, props)
            : BundledIcons.none(payload);
    var mapStarted = System.nanoTime();
    var mapping = new MappingProperties(props.sourceId(), props.importId(), false, bundled);
    var result =
        registry.decodeAndMapResult(
            mapperId, fileRecordId(objectId, props, importEnvelope), mapping, bundled.file());
    var keepStarted = System.nanoTime();
    var named = ImportedIconsPolicy.namedIn(result.features(), bundled.icons());
    var keptNew = keepIcons(named, iconOwner);
    var cost =
        new ImportCost(
            payload.length,
            bundled.icons().size(),
            named.size(),
            keptNew,
            millisBetween(readStarted, mapStarted),
            millisBetween(mapStarted, keepStarted),
            millisBetween(keepStarted, System.nanoTime()));
    logImport(result, props, importEnvelope, cost);
    return result;
  }

  /**
   * The record an imported file is mapped as: one derived from its import and the file, so each
   * time the import publishes that file, as a retry or a repeated import does, its features are the
   * same objects. A file under no import is mapped as the record it came in.
   */
  private static UUID fileRecordId(
      UUID recordId, MappingProperties props, ImportEnvelope importEnvelope) {
    return props.importId() == null
        ? recordId
        : MappedObjectIdPolicy.importedFileRecordIdOf(props.importId(), importEnvelope.blobKey());
  }

  /**
   * Reads the icons the file bundles. An archive that cannot be read bundles none, and goes to its
   * mapper as it came, which says what is wrong with it.
   */
  private BundledIcons readIcons(byte[] file, MappingProperties props) {
    try {
      return importIcons.read(file);
    } catch (IOException unreadable) {
      log.warn(
          "Import {} for source {}: its icons are not read, as the file is no archive read within"
              + " its limits: {}",
          props.importId(),
          props.sourceId(),
          unreadable.getMessage());
      return BundledIcons.none(file);
    }
  }

  /**
   * Keeps the icons the mapped features name. A media store that fails is the store's failure: the
   * record is dead-lettered to replay, as for a file that cannot be read from it.
   */
  private int keepIcons(List<BundledIcon> named, IconOwner owner) {
    if (named.isEmpty()) {
      return 0;
    }
    try {
      return importIcons.keep(named, owner);
    } catch (UncheckedIOException storeFailed) {
      throw new ImportBlobAccessException("Failed to keep an imported file's icons", storeFailed);
    }
  }

  /**
   * Reads the imported file. A file that is gone, as a connection's file is once its owner deleted
   * it, will never be read; any other failure is the store's, which a replay of the record once the
   * store is back gets past. Either fails its own record only.
   */
  private byte[] downloadImportBlob(ImportEnvelope importEnvelope) {
    var blobKey = importEnvelope.blobKey();
    try (InputStream stream = blobClient.download(blobKey)) {
      return stream.readAllBytes();
    } catch (IOException | RuntimeException e) {
      if (isGone(blobKey)) {
        throw new ImportBlobGoneException(blobKey, e);
      }
      throw new ImportBlobAccessException("Failed to access raw import blob", e);
    }
  }

  /** Whether the store says the file is not there; a store that cannot say is not taken as no. */
  private boolean isGone(String blobKey) {
    try {
      return !blobClient.exists(blobKey);
    } catch (RuntimeException _) {
      return false;
    }
  }

  private void logImport(
      DecodedMappingResult result,
      MappingProperties props,
      ImportEnvelope envelope,
      ImportCost cost) {
    if (result.errorCount() > 0) {
      if (log.isWarnEnabled()) {
        log.warn(
            "Import {} for source {} using mapper '{}' on file '{}' produced {} feature(s), {} mapped record(s), {} error(s), {} warning(s); {}",
            props.importId(),
            props.sourceId(),
            result.mapperName(),
            fileOf(envelope),
            result.featureCount(),
            result.recordCount(),
            result.errorCount(),
            result.warningCount(),
            cost);
      }
      result
          .firstError()
          .ifPresent(
              error -> {
                if (log.isWarnEnabled()) {
                  log.warn(
                      "Import {} first mapper error: {} :: {}",
                      props.importId(),
                      error.code(),
                      LogText.summarized(error.message(), MAX_SUMMARIZED_ERROR_LENGTH));
                }
              });
      return;
    }

    if (log.isInfoEnabled()) {
      log.info(
          "Import {} for source {} using mapper '{}' on file '{}' (features={}, mapped records={}, warnings={}); {}",
          props.importId(),
          props.sourceId(),
          result.mapperName(),
          fileOf(envelope),
          result.featureCount(),
          result.recordCount(),
          result.warningCount(),
          cost);
    }
  }

  /**
   * What mapping one imported file cost, logged with it: read covers fetching the file and reading
   * the icons it bundles; production volumes are unmeasured, so these say whether imports load the
   * thread that consumes the raw topic.
   */
  private record ImportCost(
      int bytes,
      int iconsBundled,
      int iconsNamed,
      int iconsKeptNew,
      long readMs,
      long mapMs,
      long keepMs) {

    @Override
    public String toString() {
      return "bytes=%d, icons bundled=%d named=%d kept new=%d, read=%d ms, map=%d ms, keep=%d ms"
          .formatted(bytes, iconsBundled, iconsNamed, iconsKeptNew, readMs, mapMs, keepMs);
    }
  }

  private static long millisBetween(long startedNanos, long endedNanos) {
    return TimeUnit.NANOSECONDS.toMillis(endedNanos - startedNanos);
  }

  /**
   * The file's name, or where it is kept when it was imported without one, as a connection's is.
   */
  static String fileOf(ImportEnvelope envelope) {
    if (envelope == null) {
      return "(unknown file)";
    }
    if (envelope.filename() != null && !envelope.filename().isBlank()) {
      return envelope.filename();
    }
    return envelope.blobKey() == null ? "(unknown file)" : envelope.blobKey();
  }

  /** An imported file that is no longer kept, which fails its own record only. */
  private static final class ImportBlobGoneException extends RuntimeException {
    private ImportBlobGoneException(String blobKey, Throwable cause) {
      super("The imported file " + blobKey + " is no longer kept", cause);
    }
  }
}
