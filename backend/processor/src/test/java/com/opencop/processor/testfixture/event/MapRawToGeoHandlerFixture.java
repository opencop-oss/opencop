// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.testfixture.event;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.opencop.core.sdk.business.usecase.integration.connection.task.ConnectionTaskDispatcher;
import com.opencop.core.sdk.model.media.BundledIcons;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupAnnouncement;
import com.opencop.core.sdk.ports.gateway.blob.BlobClient;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.ports.gateway.cache.CachePublisher;
import com.opencop.core.sdk.ports.gateway.connection.task.ConnectionTaskStore;
import com.opencop.core.sdk.ports.gateway.geo.LatestFeatureReader;
import com.opencop.core.sdk.ports.gateway.mapper.MapperProfileService;
import com.opencop.core.sdk.ports.gateway.media.ImportIcons;
import com.opencop.core.sdk.technical.gateway.mapping.ingress.EventDecoderRegistry;
import com.opencop.processor.business.usecase.dataimport.ImportRecorder;
import com.opencop.processor.business.usecase.event.ImportedFileMapping;
import com.opencop.processor.business.usecase.event.MapRawToGeoHandler;
import com.opencop.processor.business.usecase.event.RawBatchRecorder;
import com.opencop.processor.business.usecase.event.ReportedFileAttachments;
import com.opencop.processor.business.usecase.event.ReportedUrlAttachments;
import com.opencop.processor.business.usecase.livemap.OrphanHider;
import com.opencop.processor.business.usecase.objectgroup.GroupChangeRecorder;
import com.opencop.processor.business.usecase.task.ConnectionTaskRecorder;
import com.opencop.processor.ports.business.observability.mapping.MappingObservationFailureSink;
import com.opencop.processor.ports.business.observability.mapping.RealtimeMappingOutcomeObserver;
import com.opencop.processor.ports.gateway.dataimport.ImportRecordStore;
import com.opencop.processor.ports.gateway.livemap.OrphanedObjectReader;
import com.opencop.processor.ports.gateway.objectgroup.ObjectGroupMembershipStore;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Clock;
import org.geojson.Feature;
import org.springframework.transaction.support.TransactionOperations;
import tools.jackson.databind.ObjectMapper;

/**
 * Builds the raw-message handler for tests. Every collaborator a test does not give is a mock, and
 * mapped objects are published keyed, as deployments do by default.
 */
public final class MapRawToGeoHandlerFixture {

  private EventDecoderRegistry registry = mock(EventDecoderRegistry.class);
  private MessageBrokerProducer<Feature> producer = mockProducer();
  private ObjectMapper objectMapper = mock(ObjectMapper.class);
  private BlobClient blobClient = mock(BlobClient.class);
  private MessageBrokerProducer<byte[]> rawDltProducer = mockProducer();
  private RealtimeMappingOutcomeObserver mappingObserver =
      mock(RealtimeMappingOutcomeObserver.class);
  private MappingObservationFailureSink observationFailures =
      mock(MappingObservationFailureSink.class);
  private ObjectGroupMembershipStore membershipStore = mock(ObjectGroupMembershipStore.class);

  @SuppressWarnings("unchecked")
  private CachePublisher<ObjectGroupAnnouncement> groupAnnouncements = mock(CachePublisher.class);

  private ConnectionTaskStore taskStore = mock(ConnectionTaskStore.class);
  private MapperProfileService mapperProfiles = mock(MapperProfileService.class);
  private ReportedUrlAttachments urlAttachments = mock(ReportedUrlAttachments.class);
  private ReportedFileAttachments fileAttachments = mock(ReportedFileAttachments.class);
  private ImportRecordStore importRecords = mock(ImportRecordStore.class);
  private LatestFeatureReader latestRevisions = mock(LatestFeatureReader.class);
  private OrphanedObjectReader orphanedObjects = mock(OrphanedObjectReader.class);
  private ImportIcons importIcons = noBundledIcons();
  private boolean keyedPublish = true;

  private MapRawToGeoHandlerFixture() {}

  public static MapRawToGeoHandlerFixture handler() {
    return new MapRawToGeoHandlerFixture();
  }

  public MapRawToGeoHandlerFixture decodingWith(EventDecoderRegistry registry) {
    this.registry = registry;
    return this;
  }

  public MapRawToGeoHandlerFixture publishingTo(MessageBrokerProducer<Feature> producer) {
    this.producer = producer;
    return this;
  }

  public MapRawToGeoHandlerFixture readingEnvelopesWith(ObjectMapper objectMapper) {
    this.objectMapper = objectMapper;
    return this;
  }

  public MapRawToGeoHandlerFixture downloadingFrom(BlobClient blobClient) {
    this.blobClient = blobClient;
    return this;
  }

  public MapRawToGeoHandlerFixture deadLetteringTo(MessageBrokerProducer<byte[]> rawDltProducer) {
    this.rawDltProducer = rawDltProducer;
    return this;
  }

  public MapRawToGeoHandlerFixture observedBy(
      RealtimeMappingOutcomeObserver mappingObserver,
      MappingObservationFailureSink observationFailures) {
    this.mappingObserver = mappingObserver;
    this.observationFailures = observationFailures;
    return this;
  }

  /** Where the Group Changes a mapper reports are recorded. */
  public MapRawToGeoHandlerFixture recordingGroupChangesIn(ObjectGroupMembershipStore store) {
    this.membershipStore = store;
    return this;
  }

  /** Where the connection tasks a mapper reports are recorded. */
  public MapRawToGeoHandlerFixture recordingTasksIn(ConnectionTaskStore store) {
    this.taskStore = store;
    return this;
  }

  /** Where the integration of a mapper reporting tasks or Group Changes is read. */
  public MapRawToGeoHandlerFixture resolvingMappersWith(MapperProfileService mapperProfiles) {
    this.mapperProfiles = mapperProfiles;
    return this;
  }

  /** What attaches the URLs a mapper reports. */
  public MapRawToGeoHandlerFixture attachingWith(ReportedUrlAttachments urlAttachments) {
    this.urlAttachments = urlAttachments;
    return this;
  }

  /** What links the files a capability attached. */
  public MapRawToGeoHandlerFixture linkingFilesWith(ReportedFileAttachments fileAttachments) {
    this.fileAttachments = fileAttachments;
    return this;
  }

  /** Where what each import produced is recorded, and where its objects' latest revisions read. */
  public MapRawToGeoHandlerFixture recordingImportsIn(
      ImportRecordStore importRecords, LatestFeatureReader latestRevisions) {
    this.importRecords = importRecords;
    this.latestRevisions = latestRevisions;
    return this;
  }

  /** Where the batch reads which objects its records asked to hide are orphaned. */
  public MapRawToGeoHandlerFixture readingOrphansWith(OrphanedObjectReader orphanedObjects) {
    this.orphanedObjects = orphanedObjects;
    return this;
  }

  /** Where the icons an imported KMZ holds are kept. */
  public MapRawToGeoHandlerFixture keepingIconsIn(ImportIcons importIcons) {
    this.importIcons = importIcons;
    return this;
  }

  /** Publishes mapped objects without a key, as the kill switch does. */
  public MapRawToGeoHandlerFixture unkeyed() {
    this.keyedPublish = false;
    return this;
  }

  public MapRawToGeoHandler build() {
    return new MapRawToGeoHandler(
        registry,
        producer,
        objectMapper,
        rawDltProducer,
        mappingObserver,
        observationFailures,
        new RawBatchRecorder(
            TransactionOperations.withoutTransaction(),
            new GroupChangeRecorder(membershipStore, groupAnnouncements),
            fileAttachments),
        new ConnectionTaskRecorder(new ConnectionTaskDispatcher(taskStore)),
        mapperProfiles,
        urlAttachments,
        new ImportRecorder(importRecords, latestRevisions, Clock.systemUTC()),
        new OrphanHider(orphanedObjects, Clock.systemUTC()),
        new ImportedFileMapping(registry, objectMapper, blobClient, importIcons),
        keyedPublish);
  }

  @SuppressWarnings("unchecked")
  private static <T> MessageBrokerProducer<T> mockProducer() {
    return mock(MessageBrokerProducer.class);
  }

  /** Every file bundles no icons, and goes to its mapper as it came. */
  private static ImportIcons noBundledIcons() {
    var icons = mock(ImportIcons.class);
    try {
      when(icons.read(any())).thenAnswer(call -> BundledIcons.none(call.getArgument(0)));
    } catch (IOException impossible) {
      throw new UncheckedIOException(impossible);
    }
    return icons;
  }
}
