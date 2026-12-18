// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.CONTENT_KIND;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.IMPORT_ID;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.LAYER_ID;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.MAPPER_ID;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.OBJECT_ID;
import static com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders.SOURCE_ID;

import com.opencop.core.sdk.business.model.integration.connection.task.PreparedTask;
import com.opencop.core.sdk.business.model.profile.MapperProfile;
import com.opencop.core.sdk.business.policy.event.EventPartitionKeyPolicy;
import com.opencop.core.sdk.model.dataimport.ImportEnvelope;
import com.opencop.core.sdk.model.dataimport.ImportInstruction;
import com.opencop.core.sdk.model.media.AttachmentsReported;
import com.opencop.core.sdk.model.media.IconOwner;
import com.opencop.core.sdk.model.objectgroup.GroupChangesReported;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupDeleted;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupReactivated;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupRenamed;
import com.opencop.core.sdk.model.provenance.FeatureProvenance;
import com.opencop.core.sdk.model.provenance.FeatureProvenance.FeatureSourceKind;
import com.opencop.core.sdk.ports.gateway.broker.BrokerMessage;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.ports.gateway.mapper.MapperProfileService;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.DecodedMappingResult;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.MappingReports;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.WriteOnlySourceException;
import com.opencop.core.sdk.technical.gateway.broker.kafka.ProvenanceHeaders;
import com.opencop.core.sdk.technical.gateway.mapping.ingress.EventDecoderRegistry;
import com.opencop.core.sdk.technical.mapper.MappingProperties;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopMessageType;
import com.opencop.processor.business.factory.objectgroup.ObjectGroupHostRecordFactory;
import com.opencop.processor.business.model.dataimport.ImportGroupChange;
import com.opencop.processor.business.model.event.ReportedFiles;
import com.opencop.processor.business.model.event.ReportedUrls;
import com.opencop.processor.business.model.mapping.MappingResourceKind;
import com.opencop.processor.business.model.mapping.MappingResourceRef;
import com.opencop.processor.business.model.mapping.RealtimeMappingAttempt;
import com.opencop.processor.business.model.mapping.RealtimeMappingEntry;
import com.opencop.processor.business.model.objectgroup.ObjectGroupMessage;
import com.opencop.processor.business.model.objectgroup.ReportedGroupChanges;
import com.opencop.processor.business.policy.dataimport.ImportProductionPolicy;
import com.opencop.processor.business.usecase.dataimport.ImportBatch;
import com.opencop.processor.business.usecase.dataimport.ImportRecorder;
import com.opencop.processor.business.usecase.livemap.OrphanHideBatch;
import com.opencop.processor.business.usecase.livemap.OrphanHider;
import com.opencop.processor.business.usecase.task.ConnectionTaskRecorder;
import com.opencop.processor.ports.business.observability.mapping.MappingObservationFailureSink;
import com.opencop.processor.ports.business.observability.mapping.RealtimeMappingOutcomeObserver;
import com.opencop.processor.ports.business.usecase.event.MissingHeaderException;
import com.opencop.processor.ports.business.usecase.event.RawEventHandler;
import com.opencop.processor.technical.spring.dlt.DeadLetterHeaders;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.common.header.Header;
import org.apache.kafka.common.header.Headers;
import org.geojson.Feature;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import tools.jackson.databind.ObjectMapper;

public class MapRawToGeoHandler implements RawEventHandler<byte[]> {

  private static final Logger log = LoggerFactory.getLogger(MapRawToGeoHandler.class);

  private static final int MAX_SUMMARIZED_ERROR_LENGTH = 300;

  /**
   * What a record's content failed, which any sender can cause: logged without alarm, while any
   * other failure is an error.
   */
  private static final Set<String> CONTENT_FAILURES =
      Set.of(
          DeadLetterHeaders.FailureKind.MALFORMED.name(),
          DeadLetterHeaders.FailureKind.MAPPING_ERROR.name(),
          DeadLetterHeaders.FailureKind.CONTROL_UNSUPPORTED.name());

  /** The producer's and the broker's default limit on one record. */
  private static final int RECORD_LIMIT_BYTES = 1_024 * 1_024;

  /** Room left under the record limit for the record's key and headers. */
  private static final int RECORD_HEADROOM_BYTES = 16 * 1_024;

  /** The largest mapped feature one record carries; a larger one could never be published. */
  static final int MAX_MAPPED_FEATURE_BYTES = RECORD_LIMIT_BYTES - RECORD_HEADROOM_BYTES;

  private final EventDecoderRegistry registry;
  private final MessageBrokerProducer<Feature> producer;
  private final MessageBrokerProducer<byte[]> rawDltProducer;
  private final ObjectMapper objectMapper;
  private final RealtimeMappingOutcomeObserver mappingObservability;
  private final MappingObservationFailureSink observationFailureReporter;
  private final RawBatchRecorder batchRecorder;
  private final ConnectionTaskRecorder taskRecorder;
  private final MapperProfileService mapperProfiles;
  private final ReportedUrlAttachments urlAttachments;
  private final ImportRecorder importRecorder;
  private final OrphanHider orphanHider;
  private final ImportedFileMapping importedFiles;
  private final boolean keyedPublish;

  public MapRawToGeoHandler(
      final EventDecoderRegistry registry,
      final MessageBrokerProducer<Feature> producer,
      final ObjectMapper objectMapper,
      final MessageBrokerProducer<byte[]> rawDltProducer,
      final RealtimeMappingOutcomeObserver mappingObservability,
      final MappingObservationFailureSink observationFailureReporter,
      final RawBatchRecorder batchRecorder,
      final ConnectionTaskRecorder taskRecorder,
      final MapperProfileService mapperProfiles,
      final ReportedUrlAttachments urlAttachments,
      final ImportRecorder importRecorder,
      final OrphanHider orphanHider,
      final ImportedFileMapping importedFiles,
      final boolean keyedPublish) {
    this.registry = registry;
    this.producer = producer;
    this.rawDltProducer = rawDltProducer;
    this.objectMapper = objectMapper;
    this.mappingObservability = mappingObservability;
    this.observationFailureReporter = observationFailureReporter;
    this.batchRecorder = batchRecorder;
    this.taskRecorder = taskRecorder;
    this.mapperProfiles = mapperProfiles;
    this.urlAttachments = urlAttachments;
    this.importRecorder = importRecorder;
    this.orphanHider = orphanHider;
    this.importedFiles = importedFiles;
    this.keyedPublish = keyedPublish;
  }

  @Override
  public void handle(List<ConsumerRecord<String, byte[]>> messages) {
    var batch = new RawBatch(importRecorder.newBatch(), orphanHider.newBatch());

    for (ConsumerRecord<String, byte[]> message : messages) {
      try {
        mapRecord(message, batch);
      } catch (WriteOnlySourceException ex) {
        // A source that only writes decodes nothing it receives, such as bytes queued before it
        // became write-only. The payload is not faulty, so it is dropped rather than dead-lettered.
        log.debug(
            "Dropping record from partition {} offset {}: {}",
            message.partition(),
            message.offset(),
            ex.getMessage());
      } catch (DataAccessException ex) {
        // Reading what the record needs, such as its source's mapper, failed in the store: the
        // record is not proven faulty, so the batch fails and is retried, in place while the
        // store is unreachable, rather than dead-lettered record by record.
        throw ex;
      } catch (Exception ex) {
        // We publish record-local content, mapping, and output-shape failures directly to the DLT.
        // So is an imported file the blob store fails to read, or whose icons it fails to keep: it
        // is dead-lettered as an infrastructure failure, to replay once the store is back, while
        // the rest of the batch, live records included, goes on.
        // Throwing BatchListenerFailedException would re-deliver all remaining records from the
        // failed offset with retry backoff, stalling real-time CoT events whenever one import
        // fails.
        // See:
        // https://docs.spring.io/spring-kafka/reference/kafka/annotation-error-handling.html#dead-letters
        var deadLetter = rawDltMessage(message, ex);
        logDeadLettered(message, deadLetter, ex);
        batch.deadLetters.add(deadLetter);
      }
    }

    // The batch's import steps applied in its order as it was mapped, each change by import
    // resolved to what its import held where it stood. What the imports produced and forgot is now
    // recorded with the batch's memberships, in one transaction, then its tasks, before publishing
    // it: a failure before publishing retries the whole batch, which records the same imports and
    // memberships again, but for the cases the membership store describes, such as the hides of
    // what its member lists left out, and adds no task already pending. The revisions hiding what
    // each hide saw are published with the batch, and forgotten after; then those hiding what its
    // records asked to hide, or its member lists asking it left out, that the committed batch left
    // orphaned, read once for the whole batch, and not at all when nothing was asked.
    var recorded =
        batchRecorder.recordBatch(batch.imports, batch.groupMessages, batch.reportedFiles);
    var written = recorded.written();
    taskRecorder.recordBatch(batch.tasks);
    written
        .hidden()
        .forEach(
            hidden -> batch.mapped.addAll(mappedMessages(hidden.revisions(), hidden.provenance())));
    batch
        .orphans
        .hidden(recorded.leftOutToHide())
        .forEach(
            hidden -> batch.mapped.addAll(mappedMessages(hidden.revisions(), hidden.provenance())));
    if (!batch.deadLetters.isEmpty()) {
      rawDltProducer.sendAll(batch.deadLetters);
    }
    if (!batch.mapped.isEmpty()) {
      producer.sendAll(batch.mapped);
    }
    written.forgetHidden();
    urlAttachments.attachBatch(batch.reportedUrls);
  }

  /**
   * Maps one raw record, adding what it yields to the batch: one of the host's own records, its
   * record of a group change, the Group Changes a capability of the source's connection or an
   * extension operation managing it reported, the files a capability attached to its objects, or an
   * instruction about one of its imports, including a change to its objects' groups; or the
   * source's mapped objects, the Group Changes, tasks and URLs to attach its mapper reported, and,
   * for a record of an import, what it produced. A record failing adds nothing.
   */
  private void mapRecord(ConsumerRecord<String, byte[]> message, RawBatch batch) throws Exception {
    var sourceId = getUuidHeader(message.headers(), SOURCE_ID.getName());
    // The host's own record, not a message for the source's mapper: its record of what it did to
    // one of the source's groups or an instruction about one of its imports, the Group Changes a
    // capability of the source or an extension operation managing it reported, or the files a
    // capability attached. The host marks it with its type, which nothing the connection receives
    // carries.
    var hostRecordType = OpencopMessageType.of(message.headers());
    if (hostRecordType.isPresent()) {
      addHostRecord(sourceId, hostRecordType.get(), message, batch);
      return;
    }
    var objectId = getUuidHeader(message.headers(), OBJECT_ID.getName());

    var mapperId = getOptionalUuidHeader(message.headers(), MAPPER_ID.getName());
    var importId = getOptionalUuidHeader(message.headers(), IMPORT_ID.getName());
    // Whether the record is a layer's import or the source's own is decided once, here: a layer
    // import names its layer, and a record naming none where it says it does is malformed.
    var layerId = layerOf(message.headers());

    var props = new MappingProperties(sourceId, importId, false);

    // Header presence, not successful UUID parsing, excludes telemetry: on import/layer paths
    // the legacy sourceId may identify a target layer rather than a data source.
    var telemetryEligible =
        message.headers().lastHeader(IMPORT_ID.getName()) == null && layerId == null;
    var decoded = decodeFeatures(message, objectId, mapperId, props, telemetryEligible, layerId);
    var features = decoded.features();

    var integrationId = reportingIntegration(decoded);
    var recordTasks = taskRecorder.mapped(sourceId, integrationId, decoded.reports().tasks());
    var provenance = provenanceFor(message, decoded, layerId);
    var published = mappedMessages(features, provenance);
    batch.mapped.addAll(published);
    var revisions = published.stream().map(BrokerMessage::event).toList();
    // A record of the source, rather than of a layer: what it published is kept for the source,
    // once nothing of the record can fail any more, for a hide later in the batch to take off the
    // live map from when none is stored yet, and, by an import, recorded as what it produced.
    if (layerId == null) {
      batch.orphans.mapped(sourceId, revisions);
    }
    if (importId != null && layerId == null) {
      batch.imports.produced(
          sourceId, importId, ImportProductionPolicy.revisionsProduced(sourceId, revisions));
    }
    batch.orphans.requested(sourceId, decoded.reports().hideIfOrphaned(), provenance);
    batch.orphans.listed(sourceId, decoded.reports().groupChanges(), provenance);
    if (!decoded.reports().groupChanges().isEmpty()) {
      batch.groupMessages.add(
          new ReportedGroupChanges(sourceId, integrationId, decoded.reports().groupChanges()));
    }
    batch.tasks.addAll(recordTasks);
    if (!decoded.reports().attachments().isEmpty()) {
      batch.reportedUrls.add(
          new ReportedUrls(sourceId, integrationId, decoded.reports().attachments()));
    }
  }

  /**
   * The integration of the mapper that reported the record's tasks, Group Changes or URLs to
   * attach, which they are recorded for; null when its mapper belongs to no integration, or the
   * record reported none, which then looks up nothing: a record that only asks to hide objects,
   * which needs no integration, reads no mapper profile.
   */
  private UUID reportingIntegration(Decoded decoded) {
    if (!recordsForAnIntegration(decoded.reports())) {
      return null;
    }
    return mapperProfiles
        .findLatest(decoded.mapperId())
        .map(MapperProfile::integrationId)
        .orElse(null);
  }

  /** Whether the record reported tasks, Group Changes or URLs, recorded for their integration. */
  private static boolean recordsForAnIntegration(MappingReports reports) {
    return !reports.tasks().isEmpty()
        || !reports.groupChanges().isEmpty()
        || !reports.attachments().isEmpty();
  }

  /**
   * Adds the host's record to the batch's Object Group messages, the files its sources attached, or
   * its imports, by its type.
   */
  private void addHostRecord(
      UUID sourceId,
      OpencopMessageType type,
      ConsumerRecord<String, byte[]> message,
      RawBatch batch) {
    var value = message.value();
    var groupMessages = batch.groupMessages;
    switch (type) {
      case OBJECT_GROUP_DELETED ->
          groupMessages.add(
              ObjectGroupHostRecordFactory.deleted(
                  sourceId, objectMapper.readValue(value, ObjectGroupDeleted.class)));
      case OBJECT_GROUP_REACTIVATED ->
          groupMessages.add(
              ObjectGroupHostRecordFactory.created(
                  sourceId, objectMapper.readValue(value, ObjectGroupReactivated.class)));
      case OBJECT_GROUP_RENAMED ->
          groupMessages.add(
              ObjectGroupHostRecordFactory.renamed(
                  sourceId, objectMapper.readValue(value, ObjectGroupRenamed.class)));
      case GROUP_CHANGES_REPORTED -> {
        var reported = objectMapper.readValue(value, GroupChangesReported.class);
        var groupChanges = reported.groupChanges();
        groupMessages.add(
            new ReportedGroupChanges(sourceId, reported.integrationId(), groupChanges));
        batch.orphans.listed(sourceId, groupChanges, hostRecordProvenance(message));
      }
      case IMPORT_INSTRUCTION -> addImportInstruction(sourceId, message, batch);
      case ATTACHMENTS_REPORTED -> {
        var reported = objectMapper.readValue(value, AttachmentsReported.class);
        batch.reportedFiles.add(
            new ReportedFiles(sourceId, reported.integrationId(), reported.mediaAttachments()));
      }
    }
  }

  /**
   * An instruction about one of the source's imports, applied to the batch's imports in its place:
   * a change to its objects' groups becomes their Group Changes, in its place among the source's
   * Object Group messages. Its kind and group are checked before it applies, so an instruction this
   * host does not know or cannot record fails its own record only.
   */
  private void addImportInstruction(
      UUID sourceId, ConsumerRecord<String, byte[]> message, RawBatch batch) {
    var imports = batch.imports;
    var instruction = objectMapper.readValue(message.value(), ImportInstruction.class);
    var importId = instruction.importId();
    // An expression, so a kind added to the instruction fails to compile until it is handled here.
    Optional<ObjectGroupMessage> groupMessage =
        switch (instruction.effect()) {
          case HIDE -> {
            imports.hide(sourceId, importId, hostRecordProvenance(message));
            yield Optional.empty();
          }
          case FORGET -> {
            imports.forget(sourceId, importId);
            yield Optional.empty();
          }
          case JOIN ->
              Optional.of(
                  imports.grouped(groupChange(sourceId, instruction, ImportGroupChange.Kind.JOIN)));
          case LEAVE ->
              Optional.of(
                  imports.grouped(
                      groupChange(sourceId, instruction, ImportGroupChange.Kind.LEAVE)));
        };
    groupMessage.ifPresent(batch.groupMessages::add);
  }

  private static ImportGroupChange groupChange(
      UUID sourceId, ImportInstruction instruction, ImportGroupChange.Kind kind) {
    return new ImportGroupChange(
        sourceId,
        instruction.integrationId(),
        instruction.importId(),
        instruction.groupKey(),
        kind);
  }

  /**
   * Provenance for the revisions one of the host's records has published, which no mapper produced:
   * the record's own ingress identity, as a broadcast's revisions carry theirs.
   */
  private static FeatureProvenance hostRecordProvenance(ConsumerRecord<String, byte[]> message) {
    var ingressId = ingressIdOf(message);
    return new FeatureProvenance(
        FeatureSourceKind.DATA_SOURCE,
        null,
        null,
        ingressId,
        ingressId,
        Instant.ofEpochMilli(message.timestamp()),
        Instant.now());
  }

  /**
   * The features as mapped messages under the provenance's headers. A feature too large for one
   * record is left out, with a warning: it could never be published, and publishing it would fail
   * every record of the batch.
   */
  private List<BrokerMessage<Feature>> mappedMessages(
      List<Feature> features, FeatureProvenance provenance) {
    var headers = ProvenanceHeaders.toHeaders(provenance);
    var messages = new ArrayList<BrokerMessage<Feature>>(features.size());
    for (Feature feature : features) {
      // Validate before adding to the poll-wide mapped batch so synchronous Kafka serialization
      // failures remain tied to the raw record that produced the bad feature.
      var size = new ByteCount();
      objectMapper.writeValue(size, feature);
      if (size.bytes > MAX_MAPPED_FEATURE_BYTES) {
        log.warn(
            "Leaving out a mapped feature of {} bytes from ingress {}: one record carries at most {}",
            size.bytes,
            provenance.ingressId(),
            MAX_MAPPED_FEATURE_BYTES);
        continue;
      }
      messages.add(BrokerMessage.withKey(partitionKey(feature), feature, headers));
    }
    return messages;
  }

  /** No key leaves placement to the broker, which spreads the record across partitions. */
  private String partitionKey(Feature feature) {
    if (!keyedPublish) {
      return null;
    }
    return EventPartitionKeyPolicy.keyFor(feature);
  }

  /**
   * Provenance for everything one raw record produced.
   *
   * <p>{@code sourceReceivedAt} is the raw record's own Kafka timestamp — when Connect published
   * the inbound message — rather than now, so it survives a slow or retried poll unchanged. That is
   * what lets a replay write an old timestamp that the monotonic activity rule then ignores.
   *
   * <p>{@code mappingExecutionId} is derived rather than generated so an ordinary Kafka retry
   * recomputes the same value. A deliberate remap under a new mapper version therefore takes a new
   * execution id while keeping the ingress identity, which is the distinction the activity model
   * needs; a remap on the same version is indistinguishable, and does not need to be.
   */
  private FeatureProvenance provenanceFor(
      ConsumerRecord<String, byte[]> message, Decoded decoded, UUID layerId) {
    var ingressId = ingressIdOf(message);
    return new FeatureProvenance(
        layerId != null ? FeatureSourceKind.LAYER : FeatureSourceKind.DATA_SOURCE,
        decoded.mapperId(),
        decoded.mapperVersion(),
        ingressId,
        ingressId + ":" + decoded.mapperVersion(),
        Instant.ofEpochMilli(message.timestamp()),
        Instant.now());
  }

  /**
   * Where the raw record sits on its topic, which identifies its ingress however often it is read.
   */
  private static String ingressIdOf(ConsumerRecord<String, byte[]> message) {
    return message.topic() + ":" + message.partition() + ":" + message.offset();
  }

  private BrokerMessage<byte[]> rawDltMessage(
      ConsumerRecord<String, byte[]> message, Throwable failure) {
    return BrokerMessage.withKey(
        message.key(),
        message.value(),
        stringHeaders(DeadLetterHeaders.forManualRaw(message, failure)));
  }

  private Map<String, String> stringHeaders(Headers headers) {
    var stringHeaders = new LinkedHashMap<String, String>();
    headers.forEach(
        header ->
            stringHeaders.put(header.key(), new String(header.value(), StandardCharsets.UTF_8)));
    return stringHeaders;
  }

  /**
   * Decoded output plus the identity of the mapper that produced it.
   *
   * <p>The mapper identity is carried out of decoding rather than discarded because it becomes
   * feature provenance, and nothing downstream of this point can recover it. {@code mapperVersion}
   * is null on the one path that decodes without returning a result — a layer-targeted raw record —
   * where only the header's mapper id is known. Null there means "not reported", and the
   * persistence conflict rules treat it that way. That path also reports no Group Changes, asks for
   * no task, attaches nothing and asks to hide nothing.
   */
  private record Decoded(
      List<Feature> features, UUID mapperId, Integer mapperVersion, MappingReports reports) {

    static Decoded of(DecodedMappingResult result) {
      return new Decoded(
          result.features(), result.mapperId(), result.mapperVersion(), result.reports());
    }
  }

  private Decoded decodeFeatures(
      ConsumerRecord<String, byte[]> message,
      UUID objectId,
      UUID mapperId,
      MappingProperties props,
      boolean telemetryEligible,
      UUID layerId)
      throws Exception {
    var contentKind = getOptionalStringHeader(message.headers(), CONTENT_KIND.getName());
    if (ImportEnvelope.CONTENT_KIND.equals(contentKind)) {
      // What a file's mapper reports is dropped: a layer carries no Object Groups, and the mappers
      // that read imported files report nothing.
      var mapped =
          importedFiles.map(message, objectId, mapperId, props, iconOwnerOf(props, layerId));
      return new Decoded(
          mapped.features(), mapped.mapperId(), mapped.mapperVersion(), MappingReports.NONE);
    }

    if (layerId != null) {
      var features =
          mapperId != null
              ? registry.decodeAndMap(mapperId, objectId, props, message.value())
              : registry.decodeAndMap(objectId, props, message.value());
      return new Decoded(features, mapperId, null, MappingReports.NONE);
    }
    if (!telemetryEligible) {
      // A record an integration imported into its source keeps what its mapper reports, but stays
      // out of the source's real-time mapping telemetry, as every import does.
      var result =
          mapperId != null
              ? registry.decodeAndMapRealTimeResult(mapperId, objectId, props, message.value())
              : registry.decodeAndMapRealTimeResult(objectId, props, message.value());
      result.throwIfErrorDiagnostic();
      return Decoded.of(result);
    }

    // Raw bytes use an explicit mapper hint when present; otherwise decoder config resolves by
    // source. Thrown decode failures keep their existing manual-DLT routing; the catch records
    // only the bounded failed_thrown outcome before rethrowing.
    final DecodedMappingResult result;
    try {
      result =
          mapperId != null
              ? registry.decodeAndMapRealTimeResult(mapperId, objectId, props, message.value())
              : registry.decodeAndMapRealTimeResult(objectId, props, message.value());
    } catch (WriteOnlySourceException | DataAccessException e) {
      // Nothing was mapped, or the store failed rather than the source's mapping and the batch
      // retries: either way there is no mapping outcome to record against the source.
      throw e;
    } catch (RuntimeException e) {
      observeThrownMapping(props.sourceId(), message.partition(), message.offset());
      throw e;
    }
    observeMapping(props.sourceId(), message.partition(), message.offset(), result);
    result.throwIfErrorDiagnostic();
    return Decoded.of(result);
  }

  private void observeMapping(
      UUID sourceId, int partition, long offset, DecodedMappingResult result) {
    try {
      mappingObservability.observe(
          new RealtimeMappingAttempt(
              RealtimeMappingEntry.RAW_REALTIME,
              new MappingResourceRef(MappingResourceKind.DATA_SOURCE, sourceId),
              partition,
              offset),
          result);
    } catch (RuntimeException e) {
      try {
        observationFailureReporter.report(e.getClass());
      } catch (RuntimeException _) {
        // Telemetry must not make a raw record eligible for manual DLT publication.
      }
    }
  }

  private void observeThrownMapping(UUID sourceId, int partition, long offset) {
    try {
      mappingObservability.observeThrown(
          new RealtimeMappingAttempt(
              RealtimeMappingEntry.RAW_REALTIME,
              new MappingResourceRef(MappingResourceKind.DATA_SOURCE, sourceId),
              partition,
              offset));
    } catch (RuntimeException e) {
      try {
        observationFailureReporter.report(e.getClass());
      } catch (RuntimeException _) {
        // Telemetry must not make a raw record eligible for manual DLT publication.
      }
    }
  }

  /** Whose icons an imported file's are: the layer it is imported into, or else its source. */
  private static IconOwner iconOwnerOf(MappingProperties props, UUID layerId) {
    return layerId != null ? new IconOwner.Layer(layerId) : new IconOwner.Source(props.sourceId());
  }

  /** The layer a layer import names, or none for a record of the source's own. */
  private UUID layerOf(Headers headers) throws MissingHeaderException {
    return headers.lastHeader(LAYER_ID.getName()) == null
        ? null
        : getUuidHeader(headers, LAYER_ID.getName());
  }

  private String getOptionalStringHeader(Headers headers, String headerName) {
    Header header = headers.lastHeader(headerName);
    if (header != null) {
      var value = new String(header.value(), StandardCharsets.UTF_8);
      if (!value.isEmpty()) {
        return value;
      }
    }
    return null;
  }

  private UUID getOptionalUuidHeader(Headers headers, String headerName)
      throws MissingHeaderException {
    Header header = headers.lastHeader(headerName);
    if (header != null) {
      var value = new String(header.value(), StandardCharsets.UTF_8);
      if (isHeaderCompliant(value)) {
        return UUID.fromString(value);
      }
    }
    return null;
  }

  private UUID getUuidHeader(Headers headers, String headerName) throws MissingHeaderException {
    Header header = headers.lastHeader(headerName);
    if (header != null) {
      var value = new String(header.value(), StandardCharsets.UTF_8);
      if (isHeaderCompliant(value)) {
        return UUID.fromString(value);
      }
    }
    throw new MissingHeaderException(headerName);
  }

  private boolean isHeaderCompliant(Object header) {
    return header instanceof String stringHeader && !stringHeader.isEmpty();
  }

  /**
   * Logs a record dead-lettered, once: one its content failed, which any sender can cause, at WARN
   * without its stack; any other failure, as a store's, at ERROR with it. An imported file's record
   * names its import, mapper and file.
   */
  private void logDeadLettered(
      ConsumerRecord<String, byte[]> message, BrokerMessage<byte[]> deadLetter, Exception failure) {
    var kind = deadLetter.headers().get(DeadLetterHeaders.FAILURE_KIND);
    var reason =
        LogText.summarized(
            failure.getClass().getSimpleName() + ": " + failure.getMessage(),
            MAX_SUMMARIZED_ERROR_LENGTH);
    if (CONTENT_FAILURES.contains(kind)) {
      log.warn(
          "Dead-lettering the record at partition {} offset {}{} ({}): {}",
          message.partition(),
          message.offset(),
          importOf(message),
          kind,
          reason);
    } else {
      log.error(
          "Dead-lettering the record at partition {} offset {}{} ({}): {}",
          message.partition(),
          message.offset(),
          importOf(message),
          kind,
          reason,
          failure);
    }
  }

  /** For an imported file's record, its import, source, mapper and file; for any other, nothing. */
  private String importOf(ConsumerRecord<String, byte[]> message) {
    if (!ImportEnvelope.CONTENT_KIND.equals(headerText(message, CONTENT_KIND.getName()))) {
      return "";
    }
    ImportEnvelope envelope;
    try {
      envelope = objectMapper.readValue(message.value(), ImportEnvelope.class);
    } catch (RuntimeException unreadable) {
      envelope = null;
    }
    return ", import %s of source %s, mapper %s, file '%s'"
        .formatted(
            headerText(message, IMPORT_ID.getName()),
            headerText(message, SOURCE_ID.getName()),
            headerText(message, MAPPER_ID.getName()),
            ImportedFileMapping.fileOf(envelope));
  }

  private static String headerText(ConsumerRecord<String, byte[]> message, String name) {
    var header = message.headers().lastHeader(name);
    return header == null ? null : new String(header.value(), StandardCharsets.UTF_8);
  }

  /** Counts the bytes written to it, keeping none of them. */
  private static final class ByteCount extends OutputStream {

    private long bytes;

    @Override
    public void write(int b) {
      bytes++;
    }

    @Override
    public void write(byte[] b, int off, int len) {
      bytes += len;
    }
  }

  /**
   * What a raw batch yields as it is mapped, record by record, recorded and published once all of
   * it is: its dead letters, mapped objects, Object Group messages, tasks, URLs and files to
   * attach, what it does to its sources' imports, and the objects its records ask to hide should
   * the batch leave them orphaned.
   */
  private static final class RawBatch {

    private final List<BrokerMessage<byte[]>> deadLetters = new ArrayList<>();
    private final List<BrokerMessage<Feature>> mapped = new ArrayList<>();
    private final List<ObjectGroupMessage> groupMessages = new ArrayList<>();
    private final List<PreparedTask> tasks = new ArrayList<>();
    private final List<ReportedUrls> reportedUrls = new ArrayList<>();
    private final List<ReportedFiles> reportedFiles = new ArrayList<>();
    private final ImportBatch imports;
    private final OrphanHideBatch orphans;

    private RawBatch(ImportBatch imports, OrphanHideBatch orphans) {
      this.imports = imports;
      this.orphans = orphans;
    }
  }
}
