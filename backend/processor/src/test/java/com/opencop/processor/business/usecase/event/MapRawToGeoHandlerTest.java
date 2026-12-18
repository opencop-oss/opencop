// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.CONNECTION_BEHAVIOR;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.CONNECTION_EXTENSION;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.CONNECTION_INPUT;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.CONNECTION_MAPPING;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.CONNECTION_SCHEMA;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.CONNECTION_SETTINGS;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.EGRESS_MAPPING;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.GEOCODING;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.INGRESS_MAPPING;
import static com.opencop.core.sdk.business.model.integration.capability.IntegrationCapability.INTEGRATION_IDENTITY;
import static com.opencop.processor.testfixture.mapping.CotDecoderAssumptions.assumeCotDecoderPresent;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.sdk.business.model.integration.connection.HeldConnection;
import com.opencop.core.sdk.business.model.integration.connection.task.PreparedTask;
import com.opencop.core.sdk.business.model.integration.mapping.ingress.IngressMapperContributions;
import com.opencop.core.sdk.business.model.integration.mapping.ingress.IntegrationIngressMappers;
import com.opencop.core.sdk.business.model.profile.MapperProfile;
import com.opencop.core.sdk.business.policy.mapping.MappedObjectIdPolicy;
import com.opencop.core.sdk.model.dataimport.ImportEnvelope;
import com.opencop.core.sdk.model.dataimport.ImportInstruction;
import com.opencop.core.sdk.model.mapper.BundledMappers;
import com.opencop.core.sdk.model.mapper.MappingError;
import com.opencop.core.sdk.model.mapper.MappingResponse;
import com.opencop.core.sdk.model.mapper.config.MapperFormat;
import com.opencop.core.sdk.model.media.AttachmentsReported;
import com.opencop.core.sdk.model.media.BundledIcon;
import com.opencop.core.sdk.model.media.BundledIcons;
import com.opencop.core.sdk.model.media.IconOwner;
import com.opencop.core.sdk.model.media.IconUrls;
import com.opencop.core.sdk.model.objectgroup.GroupChangesReported;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupDeleted;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupReactivated;
import com.opencop.core.sdk.model.objectgroup.ObjectGroupRenamed;
import com.opencop.core.sdk.model.provenance.FeatureProvenance.FeatureSourceKind;
import com.opencop.core.sdk.ports.gateway.blob.BlobClient;
import com.opencop.core.sdk.ports.gateway.broker.BrokerMessage;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.ports.gateway.connection.task.ConnectionTaskStore;
import com.opencop.core.sdk.ports.gateway.geo.LatestFeatureReader;
import com.opencop.core.sdk.ports.gateway.mapper.MapperProfileService;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.DecodedMappingResult;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.DecodedOutputDisposition;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.GroupChange;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.MappingDiagnostic;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.MappingDiagnosticSeverity;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.PayloadIngressMapper;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.UrlAttachment;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.WriteOnlySourceException;
import com.opencop.core.sdk.ports.gateway.media.ImportIcons;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.ConnectionTaskRequest;
import com.opencop.core.sdk.ports.integration.connection.behavior.task.TaskKind;
import com.opencop.core.sdk.ports.integration.connection.extension.ConnectionTasks;
import com.opencop.core.sdk.ports.integration.connection.media.MediaAttachment;
import com.opencop.core.sdk.technical.config.FrameworkCompatibleConfigurationBeanNameGenerator;
import com.opencop.core.sdk.technical.config.integration.EnableIntegrationCapabilities;
import com.opencop.core.sdk.technical.gateway.broker.kafka.KafkaNaming;
import com.opencop.core.sdk.technical.gateway.mapping.ingress.EventDecoderRegistry;
import com.opencop.core.sdk.technical.mapper.MapperFacade;
import com.opencop.core.sdk.technical.mapper.MappingProperties;
import com.opencop.core.sdk.technical.model.opencop.OpenCopProperties;
import com.opencop.core.sdk.technical.model.opencop.elements.Element;
import com.opencop.core.sdk.technical.model.opencop.elements.ElementTypes;
import com.opencop.core.sdk.technical.model.opencop.elements.MediaIconElement;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopKafkaHeaders;
import com.opencop.core.sdk.technical.model.serializer.kafka.OpencopMessageType;
import com.opencop.core.sdk.testing.integration.connection.behavior.TestConnectionSchema.TestIntegration;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler;
import com.opencop.core.sdk.testing.integration.connection.behavior.capability.StubTaskHandler.Payload;
import com.opencop.processor.business.model.dataimport.ImportKey;
import com.opencop.processor.business.model.dataimport.ImportRecordWrites;
import com.opencop.processor.business.model.event.ReportedFiles;
import com.opencop.processor.business.model.event.ReportedUrls;
import com.opencop.processor.business.model.livemap.OrphanedObjects;
import com.opencop.processor.business.model.mapping.MappingResourceKind;
import com.opencop.processor.business.model.mapping.RealtimeMappingAttempt;
import com.opencop.processor.business.model.mapping.RealtimeMappingEntry;
import com.opencop.processor.business.model.objectgroup.GroupRowChanges;
import com.opencop.processor.business.model.objectgroup.GroupWideChange;
import com.opencop.processor.business.model.objectgroup.MembershipChange;
import com.opencop.processor.business.model.objectgroup.MembershipChanges;
import com.opencop.processor.business.model.objectgroup.RecordedStep;
import com.opencop.processor.business.model.objectgroup.RecordedSteps;
import com.opencop.processor.business.policy.event.ImportedIconsPolicy;
import com.opencop.processor.business.policy.event.StorableObjectIdPolicy;
import com.opencop.processor.business.usecase.livemap.OrphanHideBatch;
import com.opencop.processor.ports.gateway.dataimport.ImportRecordStore;
import com.opencop.processor.ports.gateway.livemap.OrphanedObjectReader;
import com.opencop.processor.ports.gateway.objectgroup.ObjectGroupMembershipStore;
import com.opencop.processor.technical.observability.mapping.MappingObservationFailureReporter;
import com.opencop.processor.technical.observability.mapping.RealtimeMappingOutcomeObservability;
import com.opencop.processor.technical.spring.dlt.DeadLetterFailureIndexer;
import com.opencop.processor.technical.spring.dlt.DeadLetterHeaders;
import com.opencop.processor.testfixture.event.MapRawToGeoHandlerFixture;
import com.opencop.processor.testfixture.mapping.SelectedPluginMapper;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.geojson.Feature;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.slf4j.LoggerFactory;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import tools.jackson.databind.ObjectMapper;

class MapRawToGeoHandlerTest {

  private static final UUID PLUGIN_INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-0000000000aa");
  private static final UUID OTHER_INTEGRATION_ID =
      UUID.fromString("00000000-0000-4000-8000-0000000000ab");
  private static final String TRACKED_OBJECT_ID = "OBJECT-1";
  private static final String OTHER_OBJECT_ID = "OBJECT-2";
  private static final String GROUP_KEY = "group-alpha";
  private static final String OTHER_GROUP_KEY = "group-bravo";

  /** Work a stub task handler of the test integration runs. */
  private static final TaskKind<Payload> FETCH_FILE = StubTaskHandler.kind("fetch-file");

  private final ObjectGroupMembershipStore membershipStore = mock(ObjectGroupMembershipStore.class);
  private final ConnectionTaskStore taskStore = mock(ConnectionTaskStore.class);
  private final MapperProfileService mapperProfiles = mock(MapperProfileService.class);
  private final ReportedUrlAttachments urlAttachments = mock(ReportedUrlAttachments.class);
  private final ImportRecordStore importRecords = mock(ImportRecordStore.class);
  private final ImportIcons importIcons = mock(ImportIcons.class);
  private final LatestFeatureReader latestRevisions = mock(LatestFeatureReader.class);
  private final OrphanedObjectReader orphanedObjects = mock(OrphanedObjectReader.class);

  /** The latest stored revisions of the objects the orphan reader finds orphaned, by source. */
  private final Map<UUID, Map<String, Feature>> storedOrphans = new HashMap<>();

  private static final ApplicationContextRunner INGRESS_REGISTRY_CONTEXT =
      applicationContext().withUserConfiguration(IngressRegistryConfig.class);
  private static final String CONTROL_COT =
      """
      <event version="2.0" uid="" type="t-x-c-t" how="m-g"
             time="2026-03-26T18:29:31Z" start="2026-03-26T18:29:31Z" stale="2026-03-26T18:29:41Z">
        <detail/>
      </event>
      """;
  private static final String UNSUPPORTED_COT =
      """
      <event version="2.0" uid="unknown" type="b-random" how="m-g"
             time="2026-03-26T18:29:31Z" start="2026-03-26T18:29:31Z" stale="2026-03-26T18:34:31Z">
        <point lat="39.0000" lon="-98.0000" hae="10.0" ce="10.0" le="10.0"/>
      </event>
      """;
  private static final String INVALID_COT =
      """
      <event version="2.0" uid="invalid" type="a-f-G-U-C-I" how="m-g"
             time="2026-03-26T18:29:31Z" start="2026-03-26T18:29:31Z" stale="2026-03-26T18:34:31Z">
        <point lat="not-a-number" lon="-98.0000" hae="10.0" ce="10.0" le="10.0"/>
      </event>
      """;

  private static ApplicationContextRunner applicationContext() {
    return new ApplicationContextRunner(
        () -> {
          var context = new AnnotationConfigApplicationContext();
          context.setBeanNameGenerator(FrameworkCompatibleConfigurationBeanNameGenerator.INSTANCE);
          return context;
        });
  }

  @Nested
  class NamedIconTests {

    /** The mapper points a feature at where Core serves the icon; those are the icons to keep. */
    @Test
    void theNamedIconsAreTheBundledOnesTheFeaturesPointAt() {
      var named = bundledIcon(UUID.randomUUID(), 64, 48);
      var unused = bundledIcon(UUID.randomUUID(), 64, 48);

      var icons =
          ImportedIconsPolicy.namedIn(
              List.of(featureWithIcon(named), featureWithIcon(named)), List.of(named, unused));

      assertEquals(List.of(named), icons);
    }

    @Test
    void aSymbolOrAFeatureWithoutOpenCopPropertiesNamesNoIcon() {
      var bare = new Feature();
      bare.setProperty("someOther", "value");

      var icons =
          ImportedIconsPolicy.namedIn(
              List.of(featureWithSymbol("SFGPUCI---*****"), bare),
              List.of(bundledIcon(UUID.randomUUID(), 64, 48)));

      assertTrue(icons.isEmpty());
    }
  }

  @Nested
  @SuppressWarnings("unchecked")
  class RoutingTests {

    private EventDecoderRegistry registry;
    private MessageBrokerProducer<Feature> producer;
    private MessageBrokerProducer<byte[]> rawDltProducer;
    private ObjectMapper objectMapper;
    private BlobClient blobClient;
    private RealtimeMappingOutcomeObservability mappingObservability;
    private MappingObservationFailureReporter observationFailureReporter;
    private MapRawToGeoHandler handler;

    @BeforeEach
    void setUp() {
      registry = mock(EventDecoderRegistry.class);
      producer = mock(MessageBrokerProducer.class);
      rawDltProducer = mock(MessageBrokerProducer.class);
      objectMapper = mock(ObjectMapper.class);
      blobClient = mock(BlobClient.class);
      mappingObservability = mock(RealtimeMappingOutcomeObservability.class);
      observationFailureReporter = mock(MappingObservationFailureReporter.class);
      handler = routing().build();
      givenEveryFileBundlesNoIcons();
    }

    /** Unless a test says otherwise, a file bundles no icons and goes to its mapper as it came. */
    private void givenEveryFileBundlesNoIcons() {
      try {
        when(importIcons.read(any())).thenAnswer(call -> BundledIcons.none(call.getArgument(0)));
      } catch (IOException impossible) {
        throw new UncheckedIOException(impossible);
      }
    }

    /** The handler over this class's collaborators, for a test to change one of them. */
    private MapRawToGeoHandlerFixture routing() {
      return MapRawToGeoHandlerFixture.handler()
          .decodingWith(registry)
          .publishingTo(producer)
          .readingEnvelopesWith(objectMapper)
          .downloadingFrom(blobClient)
          .deadLetteringTo(rawDltProducer)
          .observedBy(mappingObservability, observationFailureReporter)
          .recordingGroupChangesIn(membershipStore)
          .recordingTasksIn(taskStore)
          .resolvingMappersWith(mapperProfiles)
          .attachingWith(urlAttachments)
          .recordingImportsIn(importRecords, latestRevisions)
          .readingOrphansWith(orphanedObjects)
          .keepingIconsIn(importIcons);
    }

    /**
     * A record an integration imported into its source records the objects it produced under its
     * import, before the batch is published, and stays out of real-time mapping telemetry.
     */
    @Test
    void handle_recordsTheObjectsAnImportedRecordProducedBeforePublishing() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID))));

      var written = recordingImportWrites();

      handler.handle(List.of(importedRecord(sourceId, objectId, importId, rawBytes)));

      var order = inOrder(importRecords, producer);
      order.verify(importRecords).recordWrites(any(), any());
      order.verify(producer).sendAll(any());
      assertEquals(List.of(recording(sourceId, importId, TRACKED_OBJECT_ID)), written);
      verify(mappingObservability, never()).observe(any(), any());
    }

    /**
     * An object whose id no table can hold is not recorded under its import, so the batch records
     * and publishes the rest; validation turns that object away downstream.
     */
    @Test
    void handle_anImportedObjectWhoseIdNoTableCanHoldIsNotRecorded() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      var unstorable = "x".repeat(StorableObjectIdPolicy.MAX_LENGTH + 1);
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(
              result(
                  List.of(
                      trackedFeature(sourceId, unstorable),
                      trackedFeature(sourceId, TRACKED_OBJECT_ID))));

      var written = recordingImportWrites();

      handler.handle(List.of(importedRecord(sourceId, objectId, importId, rawBytes)));

      assertEquals(List.of(recording(sourceId, importId, TRACKED_OBJECT_ID)), written);
      verify(producer).sendAll(any());
      verifyNoInteractions(rawDltProducer);
    }

    /**
     * A feature too large for one record is left out, rather than failing the publish of every
     * record of the batch: the rest of the record is published, and recorded under its import.
     */
    @Test
    void handle_aMappedFeatureTooLargeForOneRecordIsLeftOutAndTheRestPublished() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      var huge = trackedFeature(sourceId, "huge");
      huge.setProperty("blob", "x".repeat(MapRawToGeoHandler.MAX_MAPPED_FEATURE_BYTES));
      var small = trackedFeature(sourceId, TRACKED_OBJECT_ID);
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of(huge, small)));
      var written = recordingImportWrites();
      var importing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      importing.handle(List.of(importedRecord(sourceId, objectId, importId, rawBytes)));

      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      assertEquals(
          List.of(small), published.getValue().stream().map(BrokerMessage::event).toList());
      assertEquals(List.of(recording(sourceId, importId, TRACKED_OBJECT_ID)), written);
      verifyNoInteractions(rawDltProducer);
    }

    /** An imported record keeps what its mapper reports, as any record of the source does. */
    @Test
    void handle_anImportedRecordKeepsWhatItsMapperReports() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      var url = "https://cam.example/stream/abc";
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(
              result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID)))
                  .withAttachments(List.of(new UrlAttachment(TRACKED_OBJECT_ID, url)))
                  .withGroupChanges(List.of(GroupChange.join(TRACKED_OBJECT_ID, GROUP_KEY))));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);

      var recorded = recordingSteps();
      handler.handle(List.of(importedRecord(sourceId, objectId, UUID.randomUUID(), rawBytes)));

      verify(urlAttachments).attachBatch(reported(sourceId, url));
      assertEquals(
          List.of(
              List.of(
                  new MembershipChanges(
                      List.of(),
                      Map.of(sourceId, List.of(GroupChange.join(TRACKED_OBJECT_ID, GROUP_KEY)))))),
          recorded);
    }

    /** A record that fails to map, after its mapper returned its objects, records nothing. */
    @Test
    void handle_anImportedRecordThatFailsToMapRecordsNothing() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      var unpublishable = trackedFeature(sourceId, TRACKED_OBJECT_ID);
      var recursiveProperty = new LinkedHashMap<String, Object>();
      recursiveProperty.put("self", recursiveProperty);
      unpublishable.setProperty("bad", recursiveProperty);
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of(unpublishable)));
      var importing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      importing.handle(List.of(importedRecord(sourceId, objectId, UUID.randomUUID(), rawBytes)));

      verify(rawDltProducer).sendAll(any());
      verifyNoInteractions(importRecords);
    }

    /**
     * A connection's file imported into its source, which names no layer: its objects land on the
     * source as the source's own, and what it produced is recorded under its import.
     */
    @Test
    void handle_aFileImportedIntoASourceMapsOntoItAndRecordsWhatItProduced() throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      var blobKey = "connection-files/" + sourceId + "/integration/file";
      var downloaded = new byte[] {1, 2, 3};
      var envelope = new ImportEnvelope(blobKey, null, null, null);
      var consumerRecord =
          importedRecord(
              sourceId, objectId, importId, new ObjectMapper().writeValueAsBytes(envelope));
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.MAPPER_ID.getName(),
              mapperId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.CONTENT_KIND.getName(),
              ImportEnvelope.CONTENT_KIND.getBytes(StandardCharsets.UTF_8));
      when(blobClient.download(blobKey)).thenReturn(new ByteArrayInputStream(downloaded));
      when(registry.decodeAndMapResult(
              eq(mapperId), any(UUID.class), any(MappingProperties.class), eq(downloaded)))
          .thenReturn(
              DecodedMappingResult.fromFeatures(
                  mapperId, 1, "KML-KMZ", List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID))));
      var importing = routing().readingEnvelopesWith(new ObjectMapper()).build();
      var written = recordingImportWrites();

      importing.handle(List.of(consumerRecord));

      assertEquals(List.of(recording(sourceId, importId, TRACKED_OBJECT_ID)), written);
      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      assertEquals(
          FeatureSourceKind.DATA_SOURCE.name(),
          onlyMessage(published.getValue()).headers().get("opencop-provenance-source-kind"));
      verifyNoInteractions(mappingObservability, rawDltProducer);
    }

    /**
     * A KMZ imported into a source has its icons read as the source's before it is mapped: its
     * mapper reads the KMZ without its images, and only the icons its features point at are kept,
     * as the source's, and published as the mapper wrote them; its log line says what it cost.
     */
    @Test
    void handle_aKmzImportedIntoASourceKeepsOnlyTheIconsItsFeaturesPointAt() throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = BundledMappers.KML_KMZ;
      var mediaId = UUID.randomUUID();
      var blobKey = "connection-files/" + sourceId + "/integration/file";
      var kmz = new byte[] {'P', 'K', 3, 4};
      var withoutImages = new byte[] {'P', 'K', 3, 4, 0};
      var icon = bundledIcon(mediaId, 4, 3);
      var unused = bundledIcon(UUID.randomUUID(), 2, 2);
      var bundled = new BundledIcons(withoutImages, List.of(icon, unused), List.of("doc.kml"));
      when(blobClient.download(blobKey)).thenReturn(new ByteArrayInputStream(kmz));
      when(importIcons.read(kmz)).thenReturn(bundled);
      when(registry.decodeAndMapResult(
              eq(mapperId), any(UUID.class), any(MappingProperties.class), eq(withoutImages)))
          .thenReturn(
              DecodedMappingResult.fromFeatures(
                  mapperId, 1, "KML-KMZ", List.of(featureWithIcon(icon))));
      when(importIcons.keep(List.of(icon), new IconOwner.Source(sourceId))).thenReturn(1);
      var importing = routing().readingEnvelopesWith(new ObjectMapper()).build();
      var appender = attachAppender();

      try {
        importing.handle(List.of(fileImport(sourceId, objectId, mapperId, blobKey, null)));

        assertTrue(
            appender.list.stream()
                .map(ILoggingEvent::getFormattedMessage)
                .anyMatch(
                    line ->
                        line.contains("bytes=4, icons bundled=2 named=1 kept new=1, read=")
                            && line.contains(" ms, map=")
                            && line.contains(" ms, keep=")));
      } finally {
        detachAppender(appender);
      }

      var mapped = ArgumentCaptor.forClass(MappingProperties.class);
      verify(registry)
          .decodeAndMapResult(eq(mapperId), any(UUID.class), mapped.capture(), eq(withoutImages));
      assertSame(bundled, mapped.getValue().bundledIcons());
      verify(importIcons).keep(List.of(icon), new IconOwner.Source(sourceId));
      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      var oc = (OpenCopProperties) onlyMessage(published.getValue()).event().getProperty("opencop");
      assertEquals(
          "opencop:url:/v1/icons/" + mediaId + "#4x3", oc.getElement().get(MediaIconElement.HREF));
    }

    /** As before icons were kept here: the mapper says what is wrong with the file. */
    @Test
    void handle_aKmzWhoseIconsCannotBeReadGoesToItsMapperAsItCame() throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = BundledMappers.KML_KMZ;
      var blobKey = "connection-files/" + sourceId + "/integration/file";
      var kmz = new byte[] {'P', 'K', 3, 4};
      when(blobClient.download(blobKey)).thenReturn(new ByteArrayInputStream(kmz));
      when(importIcons.read(kmz)).thenThrow(new IOException("KMZ holds more than a KMZ may"));
      when(registry.decodeAndMapResult(
              eq(mapperId), any(UUID.class), any(MappingProperties.class), eq(kmz)))
          .thenReturn(DecodedMappingResult.fromFeatures(mapperId, 1, "KML-KMZ", List.of()));
      var importing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      importing.handle(List.of(fileImport(sourceId, objectId, mapperId, blobKey, null)));

      verify(registry)
          .decodeAndMapResult(eq(mapperId), any(UUID.class), any(MappingProperties.class), eq(kmz));
      verifyNoInteractions(rawDltProducer);
    }

    /**
     * As an unreachable blob store is: the import's record is dead-lettered alone, as an
     * infrastructure failure to replay once the store is back, and the batch's live records go on.
     */
    @Test
    void handle_aMediaStoreThatFailsToKeepAnIconDeadLettersItsRecordAlone() throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = BundledMappers.KML_KMZ;
      var blobKey = "connection-files/" + sourceId + "/integration/file";
      var kmz = new byte[] {'P', 'K', 3, 4};
      var icon = bundledIcon(UUID.randomUUID(), 4, 3);
      when(blobClient.download(blobKey)).thenReturn(new ByteArrayInputStream(kmz));
      when(importIcons.read(kmz)).thenReturn(new BundledIcons(kmz, List.of(icon), List.of()));
      givenTheMappingNames(mapperId, objectId, kmz, icon);
      doThrow(new UncheckedIOException(new IOException("media store down")))
          .when(importIcons)
          .keep(any(), any());
      var importing = routing().readingEnvelopesWith(new ObjectMapper()).build();
      var fileImport = fileImport(sourceId, objectId, mapperId, blobKey, null);

      importing.handle(List.of(fileImport, liveRecordOf(sourceId)));

      assertDeadLetteredAloneAsInfrastructure(fileImport);
      assertOnlyTheLiveObjectIsPublished();
    }

    /**
     * A file its mapper refuses is the sender's doing, which anyone can cause: one WARN, without a
     * stack, naming the import's mapper and file, and no ERROR.
     */
    @Test
    void handle_aFileItsMapperRefusesIsLoggedOnceAsAWarningNamingItsImport() throws Exception {
      var sourceId = UUID.randomUUID();
      var mapperId = UUID.randomUUID();
      var blobKey = "connection-files/" + sourceId + "/integration/file";
      when(blobClient.download(blobKey)).thenReturn(new ByteArrayInputStream(new byte[] {'{'}));
      when(registry.decodeAndMapResult(eq(mapperId), any(UUID.class), any(), any()))
          .thenThrow(new IllegalArgumentException("Not a GeoJSON FeatureCollection"));
      var importing = routing().readingEnvelopesWith(new ObjectMapper()).build();
      var appender = attachAppender();

      try {
        importing.handle(List.of(fileImport(sourceId, UUID.randomUUID(), mapperId, blobKey, null)));
      } finally {
        detachAppender(appender);
      }

      assertEquals(
          List.of(),
          appender.list.stream().filter(event -> event.getLevel() == Level.ERROR).toList());
      var warnings =
          appender.list.stream()
              .filter(event -> event.getFormattedMessage().startsWith("Dead-lettering"))
              .toList();
      assertEquals(1, warnings.size());
      var warning = warnings.getFirst();
      assertEquals(Level.WARN, warning.getLevel());
      assertNull(warning.getThrowableProxy());
      assertTrue(warning.getFormattedMessage().contains("mapper " + mapperId));
      assertTrue(warning.getFormattedMessage().contains("file '" + blobKey + "'"));
      assertTrue(warning.getFormattedMessage().contains("(MALFORMED)"));
    }

    /** A store that fails is no sender's doing: one ERROR, with its stack. */
    @Test
    void handle_aFileTheStoreFailsToReadIsLoggedOnceAsAnError() throws Exception {
      var sourceId = UUID.randomUUID();
      var blobKey = "connection-files/" + sourceId + "/integration/file";
      when(blobClient.download(blobKey)).thenThrow(new IllegalStateException("blob unavailable"));
      when(blobClient.exists(blobKey)).thenReturn(true);
      var importing = routing().readingEnvelopesWith(new ObjectMapper()).build();
      var appender = attachAppender();

      try {
        importing.handle(
            List.of(fileImport(sourceId, UUID.randomUUID(), UUID.randomUUID(), blobKey, null)));
      } finally {
        detachAppender(appender);
      }

      var deadLettered =
          appender.list.stream()
              .filter(event -> event.getFormattedMessage().startsWith("Dead-lettering"))
              .toList();
      assertEquals(1, deadLettered.size());
      assertEquals(Level.ERROR, deadLettered.getFirst().getLevel());
      assertNotNull(deadLettered.getFirst().getThrowableProxy());
      assertTrue(deadLettered.getFirst().getFormattedMessage().contains("(INFRA)"));
    }

    /**
     * Only the KML and KMZ mapper reads an archive's images: any other mapper gets its file as it
     * came, images and all.
     */
    @Test
    void handle_aFileForAnotherMapperIsMappedWithItsImagesUnread() throws Exception {
      var sourceId = UUID.randomUUID();
      var mapperId = UUID.randomUUID();
      var blobKey = "connection-files/" + sourceId + "/integration/file";
      var zip = new byte[] {'P', 'K', 3, 4};
      when(blobClient.download(blobKey)).thenReturn(new ByteArrayInputStream(zip));
      when(registry.decodeAndMapResult(eq(mapperId), any(UUID.class), any(), eq(zip)))
          .thenReturn(DecodedMappingResult.fromFeatures(mapperId, 1, "OTHER", List.of()));
      var importing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      importing.handle(List.of(fileImport(sourceId, UUID.randomUUID(), mapperId, blobKey, null)));

      verify(importIcons, never()).read(any());
      verify(registry).decodeAndMapResult(eq(mapperId), any(UUID.class), any(), eq(zip));
    }

    /**
     * A layer import names its layer: one whose layer header names none is malformed, rather than a
     * layer's for its icons and the source's for its provenance.
     */
    @Test
    void handle_aRecordWhoseLayerHeaderNamesNoLayerIsDeadLettered() throws Exception {
      var sourceId = UUID.randomUUID();
      var record =
          fileImport(sourceId, UUID.randomUUID(), UUID.randomUUID(), "imports/x.kml", null);
      record.headers().add(OpencopKafkaHeaders.LAYER_ID.getName(), new byte[0]);
      var importing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      importing.handle(List.of(record));

      var deadLettered = byteBatchCaptor();
      verify(rawDltProducer).sendAll(deadLettered.capture());
      assertEquals(
          "MALFORMED",
          onlyMessage(deadLettered.getValue()).headers().get(DeadLetterHeaders.FAILURE_KIND));
      verifyNoInteractions(blobClient, producer);
    }

    /** A live record of the source, which maps to {@link #TRACKED_OBJECT_ID}. */
    private ConsumerRecord<String, byte[]> liveRecordOf(UUID sourceId) {
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {42};
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID))));
      return rawRecord(
          KafkaNaming.RAW_TOPIC, 0, 1L, sourceId.toString(), rawBytes, sourceId, objectId);
    }

    /** The record alone went to the raw DLT, as an infrastructure failure to replay. */
    private void assertDeadLetteredAloneAsInfrastructure(ConsumerRecord<String, byte[]> failed) {
      var deadLettered = byteBatchCaptor();
      verify(rawDltProducer).sendAll(deadLettered.capture());
      var message = onlyMessage(deadLettered.getValue());
      assertArrayEquals(failed.value(), message.event());
      assertEquals("INFRA", message.headers().get(DeadLetterHeaders.FAILURE_KIND));
    }

    private void assertOnlyTheLiveObjectIsPublished() {
      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      assertEquals(
          TRACKED_OBJECT_ID,
          OpenCopPropertiesParser.readFromFeature(onlyMessage(published.getValue()).event())
              .getObjectId());
    }

    /** A layer import's icons are the layer's: its readers read them. */
    @Test
    void handle_aKmzImportedIntoALayerKeepsItsIconsAsTheLayers() throws Exception {
      var layerId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = BundledMappers.KML_KMZ;
      var blobKey = "imports/2026/11/11/overlay.kmz";
      var kmz = new byte[] {'P', 'K', 3, 4};
      var icon = bundledIcon(UUID.randomUUID(), 4, 3);
      when(blobClient.download(blobKey)).thenReturn(new ByteArrayInputStream(kmz));
      when(importIcons.read(kmz)).thenReturn(new BundledIcons(kmz, List.of(icon), List.of()));
      givenTheMappingNames(mapperId, objectId, kmz, icon);
      var importing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      importing.handle(List.of(fileImport(layerId, objectId, mapperId, blobKey, layerId)));

      verify(importIcons).keep(List.of(icon), new IconOwner.Layer(layerId));
    }

    /** A file its mapper refuses, or fails to map, keeps none of the icons it bundles. */
    @Test
    void handle_aFileWhoseMappingFailsKeepsNoIcon() throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = BundledMappers.KML_KMZ;
      var blobKey = "connection-files/" + sourceId + "/integration/file";
      var zip = new byte[] {'P', 'K', 3, 4};
      when(blobClient.download(blobKey)).thenReturn(new ByteArrayInputStream(zip));
      when(importIcons.read(zip))
          .thenReturn(
              new BundledIcons(zip, List.of(bundledIcon(UUID.randomUUID(), 4, 3)), List.of()));
      when(registry.decodeAndMapResult(
              eq(mapperId), any(UUID.class), any(MappingProperties.class), eq(zip)))
          .thenThrow(
              new IllegalStateException("Received a ZIP/KMZ payload but format is not KML_KMZ"));
      var importing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      importing.handle(List.of(fileImport(sourceId, objectId, mapperId, blobKey, null)));

      verify(importIcons, never()).keep(any(), any());
    }

    /** A mapper that cannot read the file answers so, with no feature: nothing is named or kept. */
    @Test
    void handle_aFileItsMapperRefusesKeepsNoIcon() throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = BundledMappers.KML_KMZ;
      var blobKey = "connection-files/" + sourceId + "/integration/file";
      var zip = new byte[] {'P', 'K', 3, 4};
      when(blobClient.download(blobKey)).thenReturn(new ByteArrayInputStream(zip));
      when(importIcons.read(zip))
          .thenReturn(
              new BundledIcons(zip, List.of(bundledIcon(UUID.randomUUID(), 4, 3)), List.of()));
      when(registry.decodeAndMapResult(
              eq(mapperId), any(UUID.class), any(MappingProperties.class), eq(zip)))
          .thenReturn(
              DecodedMappingResult.fromMappingResponse(
                  mapperId,
                  1,
                  "JSON",
                  new MappingResponse(
                      mapperId,
                      null,
                      List.of(),
                      List.of(
                          new MappingError(
                              null,
                              "PAYLOAD_ERROR",
                              "Received a ZIP/KMZ payload but format is not KML_KMZ",
                              List.of(),
                              null)),
                      List.of())));
      var importing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      importing.handle(List.of(fileImport(sourceId, objectId, mapperId, blobKey, null)));

      verify(importIcons, never()).keep(any(), any());
    }

    /** The mapping names the icon: its one feature carries the icon's media href. */
    private void givenTheMappingNames(UUID mapperId, UUID objectId, byte[] file, BundledIcon icon)
        throws Exception {
      when(registry.decodeAndMapResult(
              eq(mapperId), any(UUID.class), any(MappingProperties.class), eq(file)))
          .thenReturn(
              DecodedMappingResult.fromFeatures(
                  mapperId, 1, "KML-KMZ", List.of(featureWithIcon(icon))));
    }

    private static ConsumerRecord<String, byte[]> fileImport(
        UUID sourceId, UUID objectId, UUID mapperId, String blobKey, UUID layerId) {
      var envelope = new ImportEnvelope(blobKey, null, null, null);
      var consumerRecord =
          importedRecord(
              sourceId,
              objectId,
              UUID.randomUUID(),
              new ObjectMapper().writeValueAsBytes(envelope));
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.MAPPER_ID.getName(),
              mapperId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.CONTENT_KIND.getName(),
              ImportEnvelope.CONTENT_KIND.getBytes(StandardCharsets.UTF_8));
      if (layerId != null) {
        consumerRecord
            .headers()
            .add(
                OpencopKafkaHeaders.LAYER_ID.getName(),
                layerId.toString().getBytes(StandardCharsets.UTF_8));
      }
      return consumerRecord;
    }

    /** A layer is no source: what an import into a layer produced is never recorded. */
    @Test
    void handle_anImportIntoALayerRecordsNothing() {
      var layerId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      var consumerRecord = importedRecord(layerId, objectId, UUID.randomUUID(), rawBytes);
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.LAYER_ID.getName(),
              layerId.toString().getBytes(StandardCharsets.UTF_8));
      when(registry.decodeAndMap(eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(List.of(trackedFeature(layerId, TRACKED_OBJECT_ID)));

      handler.handle(List.of(consumerRecord));

      verifyNoInteractions(importRecords);
      verify(producer).sendAll(any());
    }

    /**
     * Hiding an import publishes a stale revision of each object it produced, keyed like the
     * object's own revisions, then forgets the import once they are published.
     */
    @Test
    void handle_hidingAnImportPublishesItsObjectsStaleThenForgetsIt() {
      var sourceId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      when(importRecords.objectIds(sourceId, importId)).thenReturn(Set.of(TRACKED_OBJECT_ID));
      when(latestRevisions.findLatest(sourceId, Set.of(TRACKED_OBJECT_ID)))
          .thenReturn(Map.of(TRACKED_OBJECT_ID, trackedFeature(sourceId, TRACKED_OBJECT_ID)));
      var instructing = routing().readingEnvelopesWith(new ObjectMapper()).build();
      recordingImportWrites();

      instructing.handle(List.of(instructionRecord(sourceId, ImportInstruction.hide(importId))));

      var published = featureBatchCaptor();
      var order = inOrder(producer, importRecords);
      order.verify(producer).sendAll(published.capture());
      order.verify(importRecords).forget(sourceId, importId, Set.of(TRACKED_OBJECT_ID));
      var message = onlyMessage(published.getValue());
      assertStaleRevisionOf(TRACKED_OBJECT_ID, message.event());
      assertEquals(sourceId + ":" + TRACKED_OBJECT_ID, message.key());
      verifyNoInteractions(registry);
    }

    /**
     * An import's contents and its hide in one batch, as when a Processor behind on its raw topic
     * reaches both at once: nothing of the import is stored yet, so each object is hidden from what
     * the batch mapped of it, published after it on its own key.
     */
    @Test
    void handle_aHideInTheBatchThatMappedTheImportHidesWhatItMapped() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID))));
      when(importRecords.objectIds(sourceId, importId)).thenReturn(Set.of());
      recordingImportWrites();
      var instructing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      instructing.handle(
          List.of(
              importedRecord(sourceId, objectId, importId, rawBytes),
              instructionRecord(sourceId, ImportInstruction.hide(importId))));

      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      var messages = List.copyOf(published.getValue());
      assertEquals(2, messages.size());
      assertNull(
          OpenCopPropertiesParser.readFromFeature(messages.getFirst().event()).getTimestampz());
      assertStaleRevisionOf(TRACKED_OBJECT_ID, messages.getLast().event());
      assertEquals(messages.getFirst().key(), messages.getLast().key());
      verify(importRecords).forget(sourceId, importId, Set.of(TRACKED_OBJECT_ID));
    }

    /**
     * A batch that fails to publish forgets none of what its hide saw, so trying it again hides the
     * same objects, and forgets them only once they are published.
     */
    @Test
    void handle_aHideWhoseBatchFailsToPublishHidesTheSameObjectsWhenTriedAgain() {
      var sourceId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      when(importRecords.objectIds(sourceId, importId)).thenReturn(Set.of(TRACKED_OBJECT_ID));
      when(latestRevisions.findLatest(sourceId, Set.of(TRACKED_OBJECT_ID)))
          .thenReturn(Map.of(TRACKED_OBJECT_ID, trackedFeature(sourceId, TRACKED_OBJECT_ID)));
      recordingImportWrites();
      doThrow(new IllegalStateException("The broker refused the batch"))
          .doNothing()
          .when(producer)
          .sendAll(any());
      var instructing = routing().readingEnvelopesWith(new ObjectMapper()).build();
      var hiding = List.of(instructionRecord(sourceId, ImportInstruction.hide(importId)));

      assertThrows(IllegalStateException.class, () -> instructing.handle(hiding));
      verify(importRecords, never()).forget(any(), any(), any());

      instructing.handle(hiding);

      var published = featureBatchCaptor();
      verify(producer, times(2)).sendAll(published.capture());
      assertEquals(2, published.getAllValues().size());
      published
          .getAllValues()
          .forEach(batch -> assertStaleRevisionOf(TRACKED_OBJECT_ID, onlyMessage(batch).event()));
      verify(importRecords).forget(sourceId, importId, Set.of(TRACKED_OBJECT_ID));
    }

    @Test
    void handle_forgettingAnImportPublishesNothing() {
      var sourceId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      var instructing = routing().readingEnvelopesWith(new ObjectMapper()).build();
      var written = recordingImportWrites();

      instructing.handle(List.of(instructionRecord(sourceId, ImportInstruction.forget(importId))));

      assertEquals(
          List.of(new ImportRecordWrites(Set.of(new ImportKey(sourceId, importId)), Map.of())),
          written);
      verifyNoInteractions(producer, latestRevisions, registry);
    }

    /** An instruction this host does not know fails its own record only. */
    @Test
    void handle_anUnknownImportInstructionIsDeadLetteredAlone() {
      var sourceId = UUID.randomUUID();
      var instructing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      instructing.handle(
          List.of(
              instructionRecord(
                  sourceId, new ImportInstruction("replace", UUID.randomUUID(), null, null))));

      verify(rawDltProducer).sendAll(any());
      verifyNoInteractions(importRecords, latestRevisions);
    }

    /**
     * An import's contents and its join in one batch: the join applies to what the import produced
     * before it in the batch, not recorded yet, and the batch's import record and memberships are
     * recorded before it is published.
     */
    @Test
    void handle_aJoinByImportAppliesToWhatTheImportProducedEarlierInTheBatch() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID))));
      when(importRecords.objectIds(sourceId, importId)).thenReturn(Set.of());
      var written = recordingImportWrites();
      var recorded = recordingSteps();
      var instructing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      instructing.handle(
          List.of(
              importedRecord(sourceId, objectId, importId, rawBytes),
              instructionRecord(
                  sourceId, ImportInstruction.join(importId, GROUP_KEY, PLUGIN_INTEGRATION_ID))));

      var order = inOrder(importRecords, membershipStore, producer);
      order.verify(importRecords).objectIds(sourceId, importId);
      order.verify(importRecords).recordWrites(any(), any());
      order.verify(membershipStore).recordSteps(any(), any());
      order.verify(producer).sendAll(any());
      assertEquals(List.of(recording(sourceId, importId, TRACKED_OBJECT_ID)), written);
      assertEquals(
          List.of(
              List.of(
                  new MembershipChanges(
                      List.of(),
                      Map.of(sourceId, List.of(GroupChange.join(TRACKED_OBJECT_ID, GROUP_KEY)))))),
          recorded);
    }

    /** As the integration's Group Changes are: the move ended what its imports' objects joined. */
    @Test
    void handle_aLeaveByImportAskedForByAnIntegrationTheSourceLeftIsDropped() {
      var sourceId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      when(importRecords.objectIds(sourceId, importId)).thenReturn(Set.of(TRACKED_OBJECT_ID));
      var recorded = recordingSteps();
      var instructing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      instructing.handle(
          List.of(
              instructionRecord(
                  sourceId, ImportInstruction.leave(importId, GROUP_KEY, OTHER_INTEGRATION_ID))));

      assertEquals(List.of(List.of()), recorded);
      verifyNoInteractions(rawDltProducer, registry, producer);
    }

    /** Leaving a group changes memberships only: the import's objects stay on the map. */
    @Test
    void handle_aLeaveByImportTakesItsObjectsOutOfTheGroupAndPublishesNothing() {
      var sourceId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      when(importRecords.objectIds(sourceId, importId)).thenReturn(Set.of(TRACKED_OBJECT_ID));
      var recorded = recordingSteps();
      var instructing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      instructing.handle(
          List.of(
              instructionRecord(
                  sourceId, ImportInstruction.leave(importId, GROUP_KEY, PLUGIN_INTEGRATION_ID))));

      assertEquals(
          List.of(
              List.of(
                  new MembershipChanges(
                      List.of(),
                      Map.of(sourceId, List.of(GroupChange.leave(TRACKED_OBJECT_ID, GROUP_KEY)))))),
          recorded);
      verifyNoInteractions(producer, latestRevisions, rawDltProducer);
      verify(importRecords, never()).recordWrites(any(), any());
      verify(importRecords, never()).forget(any(), any(), any());
    }

    @Test
    void handle_aJoinByAnImportTheHostHasNoRecordOfChangesNothingAndFailsNothing() {
      var sourceId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      when(importRecords.objectIds(sourceId, importId)).thenReturn(Set.of());
      var instructing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      instructing.handle(
          List.of(
              instructionRecord(
                  sourceId, ImportInstruction.join(importId, GROUP_KEY, PLUGIN_INTEGRATION_ID))));

      verifyNoInteractions(membershipStore, rawDltProducer, producer);
    }

    /** As a Group Change naming one is: it fails its own record only. */
    @Test
    void handle_aChangeByImportNamingAGroupTheHostCannotRecordIsDeadLetteredAlone() {
      var sourceId = UUID.randomUUID();
      var instructing = routing().readingEnvelopesWith(new ObjectMapper()).build();

      instructing.handle(
          List.of(
              instructionRecord(
                  sourceId,
                  new ImportInstruction("join", UUID.randomUUID(), " ", PLUGIN_INTEGRATION_ID))));

      verify(rawDltProducer).sendAll(any());
      verifyNoInteractions(membershipStore, importRecords);
    }

    private static ConsumerRecord<String, byte[]> importedRecord(
        UUID sourceId, UUID objectId, UUID importId, byte[] value) {
      var consumerRecord =
          rawRecord(KafkaNaming.RAW_TOPIC, 0, 0L, sourceId.toString(), value, sourceId, objectId);
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.IMPORT_ID.getName(),
              importId.toString().getBytes(StandardCharsets.UTF_8));
      return consumerRecord;
    }

    private static ConsumerRecord<String, byte[]> instructionRecord(
        UUID sourceId, ImportInstruction instruction) {
      var value = new ObjectMapper().writeValueAsBytes(instruction);
      var consumerRecord =
          new ConsumerRecord<String, byte[]>(
              KafkaNaming.RAW_TOPIC, 0, 0L, sourceId.toString(), value);
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.SOURCE_ID.getName(),
              sourceId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.OPENCOP_TYPE.getName(),
              OpencopMessageType.IMPORT_INSTRUCTION.value().getBytes(StandardCharsets.UTF_8));
      return consumerRecord;
    }

    /**
     * The URLs a mapper reports go to be attached, with its integration, once the batch is
     * published, so a batch that fails to publish, to be tried again, attaches nothing.
     */
    @Test
    void handle_handsTheUrlsAMapperReportsToBeAttachedAfterPublishing() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      var url = "https://cam.example/stream/abc";
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(
              result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID)))
                  .withAttachments(List.of(new UrlAttachment(TRACKED_OBJECT_ID, url))));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);

      handler.handle(
          List.of(
              rawRecord(
                  KafkaNaming.RAW_TOPIC,
                  0,
                  0L,
                  sourceId.toString(),
                  rawBytes,
                  sourceId,
                  objectId)));

      var order = inOrder(producer, urlAttachments);
      order.verify(producer).sendAll(any());
      order.verify(urlAttachments).attachBatch(reported(sourceId, url));
    }

    @Test
    void handle_aBatchThatFailsToPublishAttachesNothing() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(
              result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID)))
                  .withAttachments(
                      List.of(new UrlAttachment(TRACKED_OBJECT_ID, "https://cam.example/s"))));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      doThrow(new IllegalStateException("broker unavailable")).when(producer).sendAll(any());
      var batch =
          List.of(
              rawRecord(
                  KafkaNaming.RAW_TOPIC, 0, 0L, sourceId.toString(), rawBytes, sourceId, objectId));

      assertThrows(IllegalStateException.class, () -> handler.handle(batch));

      verifyNoInteractions(urlAttachments);
    }

    @Test
    void handle_attachesNothingForARecordReportingNoUrl() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID))));

      handler.handle(
          List.of(
              rawRecord(
                  KafkaNaming.RAW_TOPIC,
                  0,
                  0L,
                  sourceId.toString(),
                  rawBytes,
                  sourceId,
                  objectId)));

      verify(producer).sendAll(any());
      verify(urlAttachments).attachBatch(List.of());
    }

    @Test
    void handle_importEnvelope_downloadsBlobAndDecodesWithMapperId() throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      var blobKey = "imports/2026/03/20/test-file.csv";
      var envelopeJson = "{\"blobKey\":\"" + blobKey + "\",\"filename\":\"test.csv\"}";
      var downloadedBytes = new byte[] {1, 2, 3, 4, 5};
      var feature = new Feature();

      var consumerRecord =
          new ConsumerRecord<String, byte[]>(
              KafkaNaming.RAW_TOPIC, 0, 0L, null, envelopeJson.getBytes(StandardCharsets.UTF_8));
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.SOURCE_ID.getName(),
              sourceId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.OBJECT_ID.getName(),
              objectId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.IMPORT_ID.getName(),
              importId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.MAPPER_ID.getName(),
              mapperId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.CONTENT_KIND.getName(),
              ImportEnvelope.CONTENT_KIND.getBytes(StandardCharsets.UTF_8));

      var envelope = new ImportEnvelope(blobKey, "test.csv", null, null);
      when(objectMapper.readValue(consumerRecord.value(), ImportEnvelope.class))
          .thenReturn(envelope);
      when(blobClient.download(blobKey)).thenReturn(new ByteArrayInputStream(downloadedBytes));
      when(registry.decodeAndMapResult(
              eq(mapperId), any(UUID.class), any(MappingProperties.class), eq(downloadedBytes)))
          .thenReturn(DecodedMappingResult.fromFeatures(mapperId, 1, "KML-KMZ", List.of(feature)));

      handler.handle(List.of(consumerRecord));

      verify(blobClient).download(blobKey);
      // Mapped as the record its import and file name, so publishing the import again maps the
      // same objects, whatever record id the publish carried.
      verify(registry)
          .decodeAndMapResult(
              eq(mapperId),
              eq(MappedObjectIdPolicy.importedFileRecordIdOf(importId, blobKey)),
              any(MappingProperties.class),
              eq(downloadedBytes));
      verifyNoInteractions(mappingObservability);
      var mappedCaptor = featureBatchCaptor();
      verify(producer).sendAll(mappedCaptor.capture());
      assertEquals(List.of(feature), events(mappedCaptor.getValue()));
    }

    @Test
    void handle_importEnvelope_ignoresGroupChangesSinceLayersCarryNoObjectGroups()
        throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = UUID.randomUUID();
      var blobKey = "imports/2026/03/20/grouped.kml";
      var envelopeJson = "{\"blobKey\":\"" + blobKey + "\",\"filename\":\"grouped.kml\"}";
      var downloadedBytes = new byte[] {1, 2, 3};
      var consumerRecord =
          new ConsumerRecord<String, byte[]>(
              KafkaNaming.RAW_TOPIC, 0, 0L, null, envelopeJson.getBytes(StandardCharsets.UTF_8));
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.SOURCE_ID.getName(),
              sourceId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.OBJECT_ID.getName(),
              objectId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.IMPORT_ID.getName(),
              UUID.randomUUID().toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.MAPPER_ID.getName(),
              mapperId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.CONTENT_KIND.getName(),
              ImportEnvelope.CONTENT_KIND.getBytes(StandardCharsets.UTF_8));
      when(objectMapper.readValue(consumerRecord.value(), ImportEnvelope.class))
          .thenReturn(new ImportEnvelope(blobKey, "grouped.kml", null, null));
      when(blobClient.download(blobKey)).thenReturn(new ByteArrayInputStream(downloadedBytes));
      when(registry.decodeAndMapResult(
              eq(mapperId), any(UUID.class), any(MappingProperties.class), eq(downloadedBytes)))
          .thenReturn(
              DecodedMappingResult.fromFeatures(mapperId, 1, "KML-KMZ", List.of(new Feature()))
                  .withGroupChanges(List.of(GroupChange.join("placemark-1", "folder-a"))));

      handler.handle(List.of(consumerRecord));

      verify(producer).sendAll(any());
      verify(membershipStore, never()).recordSteps(any(), any());
    }

    @Test
    void handle_importEnvelope_executesTheSelectedPluginMapperOnDownloadedBytes() throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      var blobKey = "imports/2026/09/11/plugin.bin";
      var envelopeBytes = "plugin envelope".getBytes(StandardCharsets.UTF_8);
      var downloadedBytes = "plugin payload".getBytes(StandardCharsets.UTF_8);

      INGRESS_REGISTRY_CONTEXT.run(
          context -> {
            var pluginMapper = context.getBean(SelectedPluginMapper.class);
            var persistedMapper =
                mapperProfile(pluginMapper).toBuilder()
                    .withIntegrationId(PLUGIN_INTEGRATION_ID)
                    .withVersion(41)
                    .build();
            when(context.getBean(MapperProfileService.class).findLatest(pluginMapper.id()))
                .thenReturn(Optional.of(persistedMapper));
            var envelope = new ImportEnvelope(blobKey, "plugin.bin", null, null);
            var consumerRecord =
                importRecord(sourceId, objectId, pluginMapper.id(), importId, envelopeBytes);
            when(objectMapper.readValue(envelopeBytes, ImportEnvelope.class)).thenReturn(envelope);
            when(blobClient.download(blobKey))
                .thenReturn(new ByteArrayInputStream(downloadedBytes));
            var actualProducer = mock(MessageBrokerProducer.class);
            var actualHandler =
                routing()
                    .decodingWith(context.getBean(EventDecoderRegistry.class))
                    .publishingTo(actualProducer)
                    .build();

            actualHandler.handle(List.of(consumerRecord));

            var messages = featureBatchCaptor();
            verify(actualProducer).sendAll(messages.capture());
            assertEquals(
                "SELECTED-PLUGIN", events(messages.getValue()).getFirst().getProperty("mappedBy"));
            assertEquals(
                "plugin payload", events(messages.getValue()).getFirst().getProperty("payload"));
            verifyNoInteractions(rawDltProducer);
          });
    }

    @Test
    void handle_importEnvelope_routesArchivedMapperUnavailableFailureToRawDlt() throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      var blobKey = "imports/2026/09/14/archived-plugin.bin";
      var envelopeBytes = "plugin envelope".getBytes(StandardCharsets.UTF_8);
      var downloadedBytes = "plugin payload".getBytes(StandardCharsets.UTF_8);

      INGRESS_REGISTRY_CONTEXT.run(
          context -> {
            var pluginMapper = context.getBean(SelectedPluginMapper.class);
            var archivedMapper =
                mapperProfile(pluginMapper).toBuilder()
                    .withIntegrationId(PLUGIN_INTEGRATION_ID)
                    .withArchived(true)
                    .build();
            when(context.getBean(MapperProfileService.class).findLatest(pluginMapper.id()))
                .thenReturn(Optional.of(archivedMapper));
            var envelope = new ImportEnvelope(blobKey, "archived-plugin.bin", null, null);
            var consumerRecord =
                importRecord(sourceId, objectId, pluginMapper.id(), importId, envelopeBytes);
            when(objectMapper.readValue(envelopeBytes, ImportEnvelope.class)).thenReturn(envelope);
            when(blobClient.download(blobKey))
                .thenReturn(new ByteArrayInputStream(downloadedBytes));
            var actualProducer = mock(MessageBrokerProducer.class);
            var actualHandler =
                routing()
                    .decodingWith(context.getBean(EventDecoderRegistry.class))
                    .publishingTo(actualProducer)
                    .build();

            actualHandler.handle(List.of(consumerRecord));

            verifyNoInteractions(actualProducer);
            var dltMessages = byteBatchCaptor();
            verify(rawDltProducer).sendAll(dltMessages.capture());
            assertEquals(
                "ingress mapper unavailable",
                onlyMessage(dltMessages.getValue()).headers().get("kafka_dlt-exception-message"));
          });
    }

    @Test
    void handle_importEnvelope_logs_mapper_errors_with_import_context() throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      var blobKey = "imports/2026/03/20/test-file.kmz";
      var envelopeJson = "{\"blobKey\":\"" + blobKey + "\",\"filename\":\"TC Map Outlines.kmz\"}";
      var downloadedBytes = new byte[] {1, 2, 3, 4, 5};

      var consumerRecord =
          new ConsumerRecord<String, byte[]>(
              KafkaNaming.RAW_TOPIC, 0, 0L, null, envelopeJson.getBytes(StandardCharsets.UTF_8));
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.SOURCE_ID.getName(),
              sourceId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.OBJECT_ID.getName(),
              objectId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.IMPORT_ID.getName(),
              importId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.MAPPER_ID.getName(),
              mapperId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.CONTENT_KIND.getName(),
              ImportEnvelope.CONTENT_KIND.getBytes(StandardCharsets.UTF_8));

      var envelope = new ImportEnvelope(blobKey, "TC Map Outlines.kmz", null, null);
      when(objectMapper.readValue(consumerRecord.value(), ImportEnvelope.class))
          .thenReturn(envelope);
      when(blobClient.download(blobKey)).thenReturn(new ByteArrayInputStream(downloadedBytes));
      when(registry.decodeAndMapResult(
              eq(mapperId), any(UUID.class), any(MappingProperties.class), eq(downloadedBytes)))
          .thenReturn(
              DecodedMappingResult.fromMappingResponse(
                  mapperId,
                  1,
                  "KML-KMZ",
                  new MappingResponse(
                      mapperId,
                      MapperFormat.KML_KMZ,
                      List.of(),
                      List.of(
                          new MappingError(
                              null,
                              "FEATURE_BUILDER_ERROR",
                              "The mapping for STYLE_FILL_COLOR is not a String",
                              null,
                              0),
                          new MappingError(
                              null,
                              "FEATURE_BUILDER_ERROR",
                              "The mapping for STYLE_FILL_COLOR is not a String",
                              null,
                              1)),
                      List.of())));

      var appender = attachAppender();

      try {
        handler.handle(List.of(consumerRecord));

        var messages = appender.list.stream().map(ILoggingEvent::getFormattedMessage).toList();
        assertEquals(2, messages.size());
        assertTrue(
            messages
                .getFirst()
                .contains(
                    "Import "
                        + importId
                        + " for source "
                        + sourceId
                        + " using mapper 'KML-KMZ' on file 'TC Map Outlines.kmz' produced 0 feature(s), 0 mapped record(s), 2 error(s), 0 warning(s)"));
        assertTrue(
            messages
                .get(1)
                .contains(
                    "Import "
                        + importId
                        + " first mapper error: FEATURE_BUILDER_ERROR :: The mapping for STYLE_FILL_COLOR is not a String"));
        verifyNoInteractions(producer);
      } finally {
        detachAppender(appender);
      }
    }

    @Test
    void handle_importEnvelope_logs_info_summary_when_zero_output_has_no_mapper_errors()
        throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      var blobKey = "imports/2026/03/20/empty-file.kmz";
      var envelopeJson = "{\"blobKey\":\"" + blobKey + "\",\"filename\":\"empty.kmz\"}";
      var downloadedBytes = new byte[] {1, 2, 3, 4, 5};

      var consumerRecord =
          new ConsumerRecord<String, byte[]>(
              KafkaNaming.RAW_TOPIC, 0, 0L, null, envelopeJson.getBytes(StandardCharsets.UTF_8));
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.SOURCE_ID.getName(),
              sourceId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.OBJECT_ID.getName(),
              objectId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.IMPORT_ID.getName(),
              importId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.MAPPER_ID.getName(),
              mapperId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.CONTENT_KIND.getName(),
              ImportEnvelope.CONTENT_KIND.getBytes(StandardCharsets.UTF_8));

      var envelope = new ImportEnvelope(blobKey, "empty.kmz", null, null);
      when(objectMapper.readValue(consumerRecord.value(), ImportEnvelope.class))
          .thenReturn(envelope);
      when(blobClient.download(blobKey)).thenReturn(new ByteArrayInputStream(downloadedBytes));
      when(registry.decodeAndMapResult(
              eq(mapperId), any(UUID.class), any(MappingProperties.class), eq(downloadedBytes)))
          .thenReturn(
              DecodedMappingResult.fromMappingResponse(
                  mapperId,
                  1,
                  "KML-KMZ",
                  new MappingResponse(
                      mapperId, MapperFormat.KML_KMZ, List.of(), List.of(), List.of())));

      var appender = attachAppender();

      try {
        handler.handle(List.of(consumerRecord));

        assertEquals(1, appender.list.size());
        assertEquals(Level.INFO, appender.list.getFirst().getLevel());
        var message = appender.list.getFirst().getFormattedMessage();
        assertTrue(message.contains("using mapper 'KML-KMZ' on file 'empty.kmz'"));
        assertTrue(message.contains("features=0, mapped records=0, warnings=0"));
        verifyNoInteractions(producer);
      } finally {
        detachAppender(appender);
      }
    }

    @Test
    void handle_importEnvelope_logs_import_context_when_mapping_throws() throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      var blobKey = "imports/2026/03/20/test-file.json";
      var envelopeJson = "{\"blobKey\":\"" + blobKey + "\",\"filename\":\"test.json\"}";
      var downloadedBytes = new byte[] {1, 2, 3, 4, 5};

      var consumerRecord =
          new ConsumerRecord<String, byte[]>(
              KafkaNaming.RAW_TOPIC, 0, 0L, "key", envelopeJson.getBytes(StandardCharsets.UTF_8));
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.SOURCE_ID.getName(),
              sourceId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.OBJECT_ID.getName(),
              objectId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.IMPORT_ID.getName(),
              importId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.MAPPER_ID.getName(),
              mapperId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.CONTENT_KIND.getName(),
              ImportEnvelope.CONTENT_KIND.getBytes(StandardCharsets.UTF_8));

      var envelope = new ImportEnvelope(blobKey, "test.json", null, null);
      when(objectMapper.readValue(consumerRecord.value(), ImportEnvelope.class))
          .thenReturn(envelope);
      when(blobClient.download(blobKey)).thenReturn(new ByteArrayInputStream(downloadedBytes));
      when(registry.decodeAndMapResult(
              eq(mapperId), any(UUID.class), any(MappingProperties.class), eq(downloadedBytes)))
          .thenThrow(new IllegalArgumentException("Bad payload token"));

      var appender = attachAppender();

      try {
        handler.handle(List.of(consumerRecord));

        var messages = appender.list.stream().map(ILoggingEvent::getFormattedMessage).toList();
        assertTrue(
            messages.stream()
                .anyMatch(
                    message ->
                        message.equals(
                            "Dead-lettering the record at partition 0 offset 0, import "
                                + importId
                                + " of source "
                                + sourceId
                                + ", mapper "
                                + mapperId
                                + ", file 'test.json' (MALFORMED): IllegalArgumentException: Bad"
                                + " payload token")));
        var dltCaptor = byteBatchCaptor();
        verify(rawDltProducer).sendAll(dltCaptor.capture());
        BrokerMessage<byte[]> dltRecord = onlyMessage(dltCaptor.getValue());
        assertArrayEquals(consumerRecord.value(), dltRecord.event());
        assertEquals(
            """
            {"sourceId":"%s","mapperId":"%s","importId":"%s"}
            """
                .formatted(sourceId, mapperId, importId)
                .trim(),
            dltRecord.headers().get(DeadLetterFailureIndexer.CONTEXT_HEADER));
      } finally {
        detachAppender(appender);
      }
    }

    @Test
    void handle_keysMappedObjectsBySourceAndObjectId() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      var feature = trackedFeature(sourceId, TRACKED_OBJECT_ID);
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of(feature)));

      handler.handle(
          List.of(
              rawRecord(
                  KafkaNaming.RAW_TOPIC,
                  0,
                  0L,
                  sourceId.toString(),
                  rawBytes,
                  sourceId,
                  objectId)));

      var mappedCaptor = featureBatchCaptor();
      verify(producer).sendAll(mappedCaptor.capture());
      assertEquals(sourceId + ":" + TRACKED_OBJECT_ID, onlyMessage(mappedCaptor.getValue()).key());
    }

    /** The store the source's mapper is read from is unreachable: nothing proves the record bad. */
    @Test
    void handle_storeFailureReadingTheSourcesMapperFailsTheBatchInsteadOfDeadLettering() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenThrow(new CannotGetJdbcConnectionException("connection refused"));

      assertThrows(
          CannotGetJdbcConnectionException.class,
          () ->
              handler.handle(
                  List.of(
                      rawRecord(
                          KafkaNaming.RAW_TOPIC,
                          0,
                          0L,
                          sourceId.toString(),
                          rawBytes,
                          sourceId,
                          objectId))));

      verifyNoInteractions(rawDltProducer, producer);
    }

    /**
     * The store failed, not the source's mapping: the batch retries in place until it returns, so
     * each attempt would otherwise count a thrown mapping against a source that did nothing wrong.
     */
    @Test
    void handle_storeFailureReadingTheSourcesMapperCountsNoMappingOutcome() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenThrow(new CannotGetJdbcConnectionException("connection refused"));
      var batch =
          List.of(
              rawRecord(
                  KafkaNaming.RAW_TOPIC, 0, 0L, sourceId.toString(), rawBytes, sourceId, objectId));

      assertThrows(CannotGetJdbcConnectionException.class, () -> handler.handle(batch));

      verify(mappingObservability, never()).observeThrown(any());
      verify(mappingObservability, never()).observe(any(), any());
    }

    /** Memberships are recorded first, so a failure before publishing retries the batch. */
    @Test
    void handle_recordsTheBatchsGroupChangesBeforePublishingItsObjects() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      var feature = trackedFeature(sourceId, TRACKED_OBJECT_ID);
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(
              result(List.of(feature))
                  .withGroupChanges(List.of(GroupChange.join(TRACKED_OBJECT_ID, GROUP_KEY))));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      var recorded = recordingSteps();

      handler.handle(
          List.of(
              rawRecord(
                  KafkaNaming.RAW_TOPIC,
                  0,
                  0L,
                  sourceId.toString(),
                  rawBytes,
                  sourceId,
                  objectId)));

      var order = inOrder(membershipStore, producer);
      order.verify(membershipStore).recordSteps(any(), any());
      order.verify(producer).sendAll(any());
      assertEquals(
          List.of(
              List.of(
                  new MembershipChanges(
                      List.of(),
                      Map.of(sourceId, List.of(GroupChange.join(TRACKED_OBJECT_ID, GROUP_KEY)))))),
          recorded);
    }

    /**
     * An object mapped and then removed in one batch, with nothing stored of it yet, leaves the map
     * from the revision the batch mapped, published after it as the removing record.
     */
    @Test
    void handle_anObjectMappedThenRemovedInOneBatchLeavesFromWhatTheBatchMapped() {
      var sourceId = UUID.randomUUID();
      var mapping = UUID.randomUUID();
      var removing = UUID.randomUUID();
      var mapped = trackedFeature(sourceId, TRACKED_OBJECT_ID);
      givenDecoded(mapping, result(List.of(mapped)));
      givenDecoded(removing, removal(TRACKED_OBJECT_ID));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      orphaningEveryRequest();

      handler.handle(List.of(raw(sourceId, mapping, 0L), raw(sourceId, removing, 1L)));

      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      var messages = List.copyOf(published.getValue());
      assertEquals(2, messages.size());
      assertSame(mapped, messages.get(0).event());
      assertStaleRevisionOf(TRACKED_OBJECT_ID, messages.get(1).event());
      assertEquals(
          KafkaNaming.RAW_TOPIC + ":0:1",
          messages.get(1).headers().get("opencop-provenance-ingress-id"));
    }

    /** What the batch mapped after the removal is the object's state now, so it stays. */
    @Test
    void handle_anObjectRemovedThenMappedAgainInOneBatchStays() {
      var sourceId = UUID.randomUUID();
      var removing = UUID.randomUUID();
      var mapping = UUID.randomUUID();
      var mapped = trackedFeature(sourceId, TRACKED_OBJECT_ID);
      givenStored(sourceId, TRACKED_OBJECT_ID);
      givenDecoded(removing, removal(TRACKED_OBJECT_ID));
      givenDecoded(mapping, result(List.of(mapped)));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      orphaningEveryRequest();

      handler.handle(List.of(raw(sourceId, removing, 0L), raw(sourceId, mapping, 1L)));

      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      assertEquals(List.of(mapped), events(published.getValue()));
      verify(orphanedObjects, never()).orphaned(any());
    }

    /**
     * Another source mapping an object of the same id after the removal keeps nothing on the map.
     */
    @Test
    void handle_anotherSourcesObjectOfTheSameIdMappedAfterARemovalKeepsNothingOnTheMap() {
      var sourceId = UUID.randomUUID();
      var otherSourceId = UUID.randomUUID();
      var removing = UUID.randomUUID();
      var mapping = UUID.randomUUID();
      var otherSourcesObject = trackedFeature(otherSourceId, TRACKED_OBJECT_ID);
      givenStored(sourceId, TRACKED_OBJECT_ID);
      givenDecoded(removing, removal(TRACKED_OBJECT_ID));
      givenDecoded(mapping, result(List.of(otherSourcesObject)));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      orphaningEveryRequest();

      handler.handle(List.of(raw(sourceId, removing, 0L), raw(otherSourceId, mapping, 1L)));

      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      var events = events(published.getValue());
      assertEquals(2, events.size());
      assertSame(otherSourcesObject, events.get(0));
      assertStaleRevisionOf(TRACKED_OBJECT_ID, events.get(1));
      assertEquals(sourceId, OpenCopPropertiesParser.readFromFeature(events.get(1)).getSource());
    }

    /** Taking objects off the map leaves one INFO line for their source, naming no object. */
    @Test
    void handle_hidingAnObjectLogsItsSourceAndCountAtInfo() {
      var sourceId = UUID.randomUUID();
      var removing = UUID.randomUUID();
      givenStored(sourceId, TRACKED_OBJECT_ID);
      givenDecoded(removing, removal(TRACKED_OBJECT_ID));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      orphaningEveryRequest();
      var appender = attachAppender();
      try {
        handler.handle(List.of(raw(sourceId, removing, 0L)));

        assertEquals(
            List.of("Taking 1 orphaned objects of source " + sourceId + " off the live map"),
            appender.list.stream()
                .filter(event -> event.getLevel() == Level.INFO)
                .map(ILoggingEvent::getFormattedMessage)
                .filter(message -> message.startsWith("Taking "))
                .toList());
      } finally {
        detachAppender(appender);
      }
    }

    /**
     * An id with no revision, as one its source never sent or one not stored yet, has nothing to
     * take off the map: it is logged at INFO, as the two cannot be told apart, and nothing warns.
     */
    @Test
    void handle_removingAnObjectWithNoRevisionPublishesNothingAndOnlyLogsIt() {
      var sourceId = UUID.randomUUID();
      var removing = UUID.randomUUID();
      givenDecoded(removing, removal(TRACKED_OBJECT_ID));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      orphaningEveryRequest();
      var appender = attachAppender();
      try {
        handler.handle(List.of(raw(sourceId, removing, 0L)));

        verify(producer, never()).sendAll(any());
        assertTrue(appender.list.stream().noneMatch(event -> event.getLevel() == Level.WARN));
        assertEquals(
            List.of(
                "Orphan not hidden, no revision stored nor mapped in this batch to take off the map:"
                    + " source="
                    + sourceId
                    + " objectId="
                    + TRACKED_OBJECT_ID),
            appender.list.stream()
                .filter(event -> event.getLevel() == Level.INFO)
                .map(ILoggingEvent::getFormattedMessage)
                .filter(message -> message.startsWith("Orphan not hidden"))
                .toList());
      } finally {
        detachAppender(appender);
      }
    }

    /** A batch whose records ask to hide nothing reads nothing to find orphans. */
    @Test
    void handle_aBatchAskingToHideNothingReadsNoOrphans() {
      var sourceId = UUID.randomUUID();
      var mapping = UUID.randomUUID();
      givenDecoded(mapping, result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID))));

      handler.handle(List.of(raw(sourceId, mapping, 0L)));

      verifyNoInteractions(orphanedObjects);
    }

    /**
     * However many records of however many sources ask to hide, the batch records their Group
     * Changes in one step and reads its orphans once, after recording them and before publishing.
     */
    @Test
    void handle_aBatchReadsItsOrphansOnceAfterRecordingItsMemberships() {
      var sourceId = UUID.randomUUID();
      var otherSourceId = UUID.randomUUID();
      var first = UUID.randomUUID();
      var second = UUID.randomUUID();
      var third = UUID.randomUUID();
      givenStored(sourceId, TRACKED_OBJECT_ID);
      givenDecoded(first, removal(TRACKED_OBJECT_ID));
      givenDecoded(second, removal(OTHER_OBJECT_ID));
      givenDecoded(third, removal(TRACKED_OBJECT_ID));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      var steps = orphaningEveryRequest();

      handler.handle(
          List.of(
              raw(sourceId, first, 0L), raw(sourceId, second, 1L), raw(otherSourceId, third, 2L)));

      var order = inOrder(membershipStore, orphanedObjects, producer);
      order.verify(membershipStore).recordSteps(any(), any());
      order
          .verify(orphanedObjects)
          .orphaned(
              Map.of(
                  sourceId,
                  Set.of(TRACKED_OBJECT_ID, OTHER_OBJECT_ID),
                  otherSourceId,
                  Set.of(TRACKED_OBJECT_ID)));
      order.verify(producer).sendAll(any());
      verify(orphanedObjects, times(1)).orphaned(any());
      assertEquals(1, steps.getFirst().size());
    }

    /** An object the batch left in a group, or an import produced, stays. */
    @Test
    void handle_anObjectTheReaderFindsNotOrphanedStays() {
      var sourceId = UUID.randomUUID();
      var removing = UUID.randomUUID();
      givenDecoded(removing, removal(TRACKED_OBJECT_ID));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      recordingSteps();
      when(orphanedObjects.orphaned(any())).thenReturn(Map.of());

      handler.handle(List.of(raw(sourceId, removing, 0L)));

      verify(orphanedObjects).orphaned(Map.of(sourceId, Set.of(TRACKED_OBJECT_ID)));
      verify(producer, never()).sendAll(any());
    }

    /**
     * A record asking to hide with no Group Change, as a mapper may with no leave, records no
     * membership and reads no mapper profile: its batch takes no source lock, and only reads its
     * orphans.
     */
    @Test
    void handle_aRequestWithNoGroupChangeRecordsNoMembership() {
      var sourceId = UUID.randomUUID();
      var hiding = UUID.randomUUID();
      givenStored(sourceId, TRACKED_OBJECT_ID);
      givenDecoded(
          hiding,
          DecodedMappingResult.acceptedNoOutput(UUID.randomUUID(), 1, "test")
              .withHideIfOrphaned(List.of(TRACKED_OBJECT_ID)));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      orphaningEveryRequest();

      handler.handle(List.of(raw(sourceId, hiding, 0L)));

      verify(membershipStore, never()).recordSteps(any(), any());
      verify(orphanedObjects).orphaned(Map.of(sourceId, Set.of(TRACKED_OBJECT_ID)));
      verify(mapperProfiles, never()).findLatest(any());
      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      assertStaleRevisionOf(TRACKED_OBJECT_ID, events(published.getValue()).getFirst());
    }

    private void givenDecoded(UUID recordId, DecodedMappingResult decoded) {
      when(registry.decodeAndMapRealTimeResult(
              eq(recordId), any(MappingProperties.class), any(byte[].class)))
          .thenReturn(decoded);
    }

    /**
     * A member list a source's action reported, asking to hide what it leaves orphaned, takes off
     * the map each object it left out that the committed batch left orphaned, read with the batch's
     * other requests, under the list's own record.
     */
    @Test
    void handle_aMemberListHidingWhatItLeavesOutTakesItsOrphansOffTheMap() {
      var sourceId = UUID.randomUUID();
      var listing = hidingMemberList(sourceId);
      givenStored(sourceId, TRACKED_OBJECT_ID);
      orphaningEveryRequest(new MembershipChange(sourceId, GROUP_KEY, TRACKED_OBJECT_ID, false));

      handler.handle(List.of(listing));

      verify(orphanedObjects).orphaned(Map.of(sourceId, Set.of(TRACKED_OBJECT_ID)));
      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      var messages = List.copyOf(published.getValue());
      assertEquals(1, messages.size());
      assertStaleRevisionOf(TRACKED_OBJECT_ID, messages.getFirst().event());
      assertEquals(
          KafkaNaming.RAW_TOPIC + ":0:0",
          messages.getFirst().headers().get("opencop-provenance-ingress-id"));
    }

    /** What the batch mapped after the member list is the object's state now, so it stays. */
    @Test
    void handle_anObjectMappedAgainAfterTheMemberListThatLeftItOutStays() {
      var sourceId = UUID.randomUUID();
      var mapping = UUID.randomUUID();
      var mapped = trackedFeature(sourceId, TRACKED_OBJECT_ID);
      givenStored(sourceId, TRACKED_OBJECT_ID);
      givenDecoded(mapping, result(List.of(mapped)));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      orphaningEveryRequest(new MembershipChange(sourceId, GROUP_KEY, TRACKED_OBJECT_ID, false));

      handler.handle(List.of(hidingMemberList(sourceId), raw(sourceId, mapping, 1L)));

      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      assertEquals(List.of(mapped), events(published.getValue()));
      verify(orphanedObjects, never()).orphaned(any());
    }

    /** A member list that left nothing out reads nothing, as most member lists change nothing. */
    @Test
    void handle_aMemberListLeavingNothingOutReadsNoOrphans() {
      var sourceId = UUID.randomUUID();
      orphaningEveryRequest();

      handler.handle(List.of(hidingMemberList(sourceId)));

      verifyNoInteractions(orphanedObjects);
    }

    /**
     * An object two member lists of the batch left out, of two of its groups, goes off the map
     * once, under the first list.
     */
    @Test
    void handle_anObjectTwoMemberListsLeftOutGoesOffTheMapOnce() {
      var sourceId = UUID.randomUUID();
      givenStored(sourceId, TRACKED_OBJECT_ID);
      orphaningEveryRequest(
          new MembershipChange(sourceId, GROUP_KEY, TRACKED_OBJECT_ID, false),
          new MembershipChange(sourceId, OTHER_GROUP_KEY, TRACKED_OBJECT_ID, false));

      handler.handle(List.of(hidingMemberLists(sourceId, GROUP_KEY, OTHER_GROUP_KEY)));

      verify(orphanedObjects).orphaned(Map.of(sourceId, Set.of(TRACKED_OBJECT_ID)));
      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      var messages = List.copyOf(published.getValue());
      assertEquals(1, messages.size());
      assertStaleRevisionOf(TRACKED_OBJECT_ID, messages.getFirst().event());
    }

    /**
     * A member list dropping an object an earlier list of the batch kept takes it off the map
     * though the batch mapped it between them: the later list ended its membership, after that
     * revision.
     */
    @Test
    void handle_aMemberListDroppingWhatAnEarlierOneKeptHidesItPastARevisionBetweenThem() {
      var sourceId = UUID.randomUUID();
      var mapping = UUID.randomUUID();
      var mapped = trackedFeature(sourceId, TRACKED_OBJECT_ID);
      givenStored(sourceId, TRACKED_OBJECT_ID);
      givenDecoded(mapping, result(List.of(mapped)));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      orphaningEveryRequest(new MembershipChange(sourceId, GROUP_KEY, TRACKED_OBJECT_ID, false));

      handler.handle(
          List.of(
              reportedChanges(sourceId, 0L, hidingList(TRACKED_OBJECT_ID)),
              raw(sourceId, mapping, 1L),
              reportedChanges(sourceId, 2L, hidingList())));

      verify(orphanedObjects).orphaned(Map.of(sourceId, Set.of(TRACKED_OBJECT_ID)));
      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      var events = events(published.getValue());
      assertEquals(2, events.size());
      assertEquals(mapped, events.getFirst());
      assertStaleRevisionOf(TRACKED_OBJECT_ID, events.get(1));
    }

    /**
     * An object the group's first member list dropped stays when the batch maps it after that list,
     * however many lists drop it after: none of them ended a membership it no longer had.
     */
    @Test
    void handle_anObjectTheFirstMemberListDroppedStaysMappedAfterIt() {
      var sourceId = UUID.randomUUID();
      var mapping = UUID.randomUUID();
      var mapped = trackedFeature(sourceId, TRACKED_OBJECT_ID);
      givenStored(sourceId, TRACKED_OBJECT_ID);
      givenDecoded(mapping, result(List.of(mapped)));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      orphaningEveryRequest(new MembershipChange(sourceId, GROUP_KEY, TRACKED_OBJECT_ID, false));

      handler.handle(
          List.of(
              reportedChanges(sourceId, 0L, hidingList()),
              raw(sourceId, mapping, 1L),
              reportedChanges(sourceId, 2L, hidingList())));

      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      assertEquals(List.of(mapped), events(published.getValue()));
      verify(orphanedObjects, never()).orphaned(any());
    }

    /**
     * An object the batch joined and a later member list dropped goes off the map, though recording
     * the batch nets the join away and reports no membership of it ended.
     */
    @Test
    void handle_anObjectTheBatchJoinedAndAMemberListDroppedGoesOffTheMap() {
      var sourceId = UUID.randomUUID();
      givenStored(sourceId, TRACKED_OBJECT_ID);
      orphaningEveryRequest();

      handler.handle(
          List.of(
              reportedChanges(sourceId, 0L, GroupChange.join(TRACKED_OBJECT_ID, GROUP_KEY)),
              reportedChanges(sourceId, 1L, hidingList())));

      verify(orphanedObjects).orphaned(Map.of(sourceId, Set.of(TRACKED_OBJECT_ID)));
      var published = featureBatchCaptor();
      verify(producer).sendAll(published.capture());
      assertStaleRevisionOf(TRACKED_OBJECT_ID, events(published.getValue()).getFirst());
    }

    /** The group's member list, asking to hide what it leaves out. */
    private static GroupChange hidingList(String... members) {
      return GroupChange.members(GROUP_KEY, Set.of(members), GroupChange.Orphans.HIDE);
    }

    /**
     * The source's action reporting these Group Changes, at its offset in the batch's partition,
     * each such record read as its own.
     */
    private ConsumerRecord<String, byte[]> reportedChanges(
        UUID sourceId, long offset, GroupChange... changes) {
      var value = ("{\"offset\":" + offset + "}").getBytes(StandardCharsets.UTF_8);
      var reported =
          new ConsumerRecord<String, byte[]>(
              KafkaNaming.RAW_TOPIC, 0, offset, sourceId.toString(), value);
      reported
          .headers()
          .add(
              OpencopKafkaHeaders.SOURCE_ID.getName(),
              sourceId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.OPENCOP_TYPE.getName(),
              OpencopMessageType.GROUP_CHANGES_REPORTED.value().getBytes(StandardCharsets.UTF_8));
      when(objectMapper.readValue(value, GroupChangesReported.class))
          .thenReturn(GroupChangesReported.of(PLUGIN_INTEGRATION_ID, List.of(changes)));
      return reported;
    }

    /** The source's action reporting its group's members, asking to hide what they leave out. */
    private ConsumerRecord<String, byte[]> hidingMemberList(UUID sourceId) {
      return hidingMemberLists(sourceId, GROUP_KEY);
    }

    /**
     * The source's action reporting the members of its groups, here none, asking to hide what the
     * lists leave out.
     */
    private ConsumerRecord<String, byte[]> hidingMemberLists(UUID sourceId, String... groupKeys) {
      var listing = hostRecord(sourceId, OpencopMessageType.GROUP_CHANGES_REPORTED);
      var lists =
          Arrays.stream(groupKeys)
              .map(groupKey -> GroupChange.members(groupKey, Set.of(), GroupChange.Orphans.HIDE))
              .toList();
      when(objectMapper.readValue(listing.value(), GroupChangesReported.class))
          .thenReturn(GroupChangesReported.of(PLUGIN_INTEGRATION_ID, lists));
      return listing;
    }

    private void givenStored(UUID sourceId, String objectId) {
      storedOrphans.put(sourceId, Map.of(objectId, trackedFeature(sourceId, objectId)));
    }

    /** A record of the source's own, at its offset in the batch's partition. */
    private static ConsumerRecord<String, byte[]> raw(UUID sourceId, UUID recordId, long offset) {
      return rawRecord(
          KafkaNaming.RAW_TOPIC,
          0,
          offset,
          sourceId.toString(),
          new byte[] {1},
          sourceId,
          recordId);
    }

    /** A record removing the object from its group, asking to hide it should that orphan it. */
    private static DecodedMappingResult removal(String objectId) {
      return DecodedMappingResult.acceptedNoOutput(UUID.randomUUID(), 1, "test")
          .withGroupChanges(List.of(GroupChange.leave(objectId, GROUP_KEY)))
          .withHideIfOrphaned(List.of(objectId));
    }

    /**
     * A mapper's Group Changes are recorded for its own integration: those still reported for a
     * source bound to another, as after a move, are dropped, and its objects are still published.
     */
    @Test
    void handle_aMappersGroupChangesForASourceBoundToAnotherIntegrationAreDropped() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(
              result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID)))
                  .withGroupChanges(List.of(GroupChange.join(TRACKED_OBJECT_ID, GROUP_KEY))));
      givenEveryMapperOf(OTHER_INTEGRATION_ID);
      var recorded = recordingSteps();

      handler.handle(
          List.of(
              rawRecord(
                  KafkaNaming.RAW_TOPIC,
                  0,
                  0L,
                  sourceId.toString(),
                  rawBytes,
                  sourceId,
                  objectId)));

      assertEquals(List.of(List.of()), recorded);
      verify(producer).sendAll(any());
      verifyNoInteractions(rawDltProducer);
    }

    /** A record asking only for work maps nothing, and its task is stored before publishing. */
    @Test
    void handle_storesTheTasksAMapperAskedForAndPublishesNothingForThem() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      var mapperId = UUID.randomUUID();
      var payload = new Payload("file-1", 1);
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(
              DecodedMappingResult.acceptedNoOutput(mapperId, 1, "test")
                  .withTasks(List.of(ConnectionTaskRequest.of(FETCH_FILE, payload))));
      givenMapperOfThePluginIntegration(mapperId);
      when(taskStore.encode(payload)).thenReturn("{\"hash\":\"9f2e\"}");

      handler.handle(
          List.of(
              rawRecord(
                  KafkaNaming.RAW_TOPIC,
                  0,
                  0L,
                  sourceId.toString(),
                  rawBytes,
                  sourceId,
                  objectId)));

      verify(taskStore)
          .storeAll(
              eq(
                  List.of(
                      new PreparedTask(
                          sourceId,
                          PLUGIN_INTEGRATION_ID,
                          "fetch-file",
                          "file-1",
                          "{\"hash\":\"9f2e\"}"))),
              any());
      verifyNoInteractions(producer, rawDltProducer);
    }

    /**
     * Its tasks are stored before the batch is published, so a store that fails fails the batch, to
     * be tried again, rather than publishing objects whose work is lost.
     */
    @Test
    void handle_aTaskStoreThatFailsFailsTheBatchBeforeAnythingIsPublished() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      var payload = new Payload("file-1", 1);
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(
              result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID)))
                  .withTasks(List.of(ConnectionTaskRequest.of(FETCH_FILE, payload))));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      when(taskStore.encode(payload)).thenReturn("{\"hash\":\"9f2e\"}");
      when(taskStore.storeAll(any(), any()))
          .thenThrow(new CannotGetJdbcConnectionException("database unavailable"));
      var batch =
          List.of(
              rawRecord(
                  KafkaNaming.RAW_TOPIC, 0, 0L, sourceId.toString(), rawBytes, sourceId, objectId));

      assertThrows(CannotGetJdbcConnectionException.class, () -> handler.handle(batch));

      verifyNoInteractions(producer, rawDltProducer);
    }

    /** A task over the host's limits is the mapper's bug: its record dead-letters whole. */
    @Test
    void handle_aTaskOverTheHostsLimitsDeadLettersItsRecordAndKeepsNothingOfIt() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(
              result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID)))
                  .withTasks(
                      List.of(ConnectionTaskRequest.of(FETCH_FILE, new Payload("file-1", null)))));
      givenEveryMapperOf(PLUGIN_INTEGRATION_ID);
      when(taskStore.encode(any())).thenReturn("x".repeat(ConnectionTasks.MAX_PAYLOAD_BYTES + 1));

      handler.handle(
          List.of(
              rawRecord(
                  KafkaNaming.RAW_TOPIC,
                  0,
                  0L,
                  sourceId.toString(),
                  rawBytes,
                  sourceId,
                  objectId)));

      verify(rawDltProducer).sendAll(any());
      verify(taskStore, never()).storeAll(any(), any());
      verifyNoInteractions(producer);
    }

    /** Only an integration runs tasks, so a mapper of none asking for one is a bug in it. */
    @Test
    void handle_tasksFromAMapperOfNoIntegrationDeadLetterTheirRecordAndKeepNothingOfIt() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(
              result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID)))
                  .withTasks(
                      List.of(ConnectionTaskRequest.of(FETCH_FILE, new Payload("file-1", null)))));
      when(mapperProfiles.findLatest(any()))
          .thenReturn(Optional.of(MapperProfile.builder().build()));

      handler.handle(
          List.of(
              rawRecord(
                  KafkaNaming.RAW_TOPIC,
                  0,
                  0L,
                  sourceId.toString(),
                  rawBytes,
                  sourceId,
                  objectId)));

      verify(rawDltProducer).sendAll(any());
      verify(taskStore, never()).storeAll(any(), any());
      verifyNoInteractions(producer);
    }

    /**
     * A raw record a Connect not yet upgraded stamped with its Java type is the source's own
     * message: only the host's stable type values mark host records.
     */
    @Test
    void handle_aRawRecordWithAnUnknownTypeIsMappedAsTheSourcesMessage() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID))));
      var consumerRecord =
          rawRecord(
              KafkaNaming.RAW_TOPIC, 0, 0L, sourceId.toString(), rawBytes, sourceId, objectId);
      consumerRecord
          .headers()
          .add(OpencopKafkaHeaders.OPENCOP_TYPE.getName(), "[B".getBytes(StandardCharsets.UTF_8));

      handler.handle(List.of(consumerRecord));

      verify(producer).sendAll(any());
      verifyNoInteractions(membershipStore, rawDltProducer);
    }

    /** The host's deletion of a group reaches the processor as a record no mapper reads. */
    @Test
    void handle_theHostDeletingAGroupEndsItsMembershipsForgetsItWasGoneAndMapsNothing() {
      var sourceId = UUID.randomUUID();
      var consumerRecord = hostRecord(sourceId, OpencopMessageType.OBJECT_GROUP_DELETED);
      when(objectMapper.readValue(consumerRecord.value(), ObjectGroupDeleted.class))
          .thenReturn(new ObjectGroupDeleted(GROUP_KEY, ObjectGroupDeleted.Change.DELETED));
      var recorded = recordingSteps();

      handler.handle(List.of(consumerRecord));

      assertEquals(
          List.of(
              List.of(
                  new MembershipChanges(
                      List.of(
                          new GroupWideChange(
                              sourceId,
                              GROUP_KEY,
                              true,
                              Set.of(),
                              true,
                              false,
                              GroupRowChanges.NONE.withDeleted(),
                              false)),
                      Map.of()))),
          recorded);
      verifyNoInteractions(registry, producer);
    }

    @Test
    void handle_theHostReactivatingAGroupForgetsItWasGoneAndMapsNothing() {
      var sourceId = UUID.randomUUID();
      var consumerRecord = hostRecord(sourceId, OpencopMessageType.OBJECT_GROUP_REACTIVATED);
      when(objectMapper.readValue(consumerRecord.value(), ObjectGroupReactivated.class))
          .thenReturn(
              new ObjectGroupReactivated(GROUP_KEY, ObjectGroupReactivated.Change.REACTIVATED));
      var recorded = recordingSteps();

      handler.handle(List.of(consumerRecord));

      assertEquals(
          List.of(
              List.of(
                  new MembershipChanges(
                      List.of(new GroupWideChange(sourceId, GROUP_KEY, false, true, false)),
                      Map.of()))),
          recorded);
      verifyNoInteractions(registry, producer);
    }

    @Test
    void handle_theHostRenamingAGroupIsRecordedAsSuchAndMapsNothing() {
      var sourceId = UUID.randomUUID();
      var consumerRecord = hostRecord(sourceId, OpencopMessageType.OBJECT_GROUP_RENAMED);
      when(objectMapper.readValue(consumerRecord.value(), ObjectGroupRenamed.class))
          .thenReturn(new ObjectGroupRenamed(GROUP_KEY));
      var recorded = recordingSteps();

      handler.handle(List.of(consumerRecord));

      assertEquals(
          List.of(
              List.of(
                  new MembershipChanges(
                      List.of(
                          new GroupWideChange(
                              sourceId,
                              GROUP_KEY,
                              false,
                              Set.of(),
                              false,
                              false,
                              GroupRowChanges.NONE.withRenamed(),
                              false)),
                      Map.of()))),
          recorded);
      verifyNoInteractions(registry, producer);
    }

    /**
     * What a source's on-connect action reports is recorded as the source's Group Changes, as a
     * mapper's are, though no mapper reads it.
     */
    @Test
    void handle_theGroupChangesASourcesActionReportedAreRecordedAsItsOwnAndMapNothing() {
      var sourceId = UUID.randomUUID();
      var consumerRecord = hostRecord(sourceId, OpencopMessageType.GROUP_CHANGES_REPORTED);
      var join = GroupChange.join(TRACKED_OBJECT_ID, GROUP_KEY);
      when(objectMapper.readValue(consumerRecord.value(), GroupChangesReported.class))
          .thenReturn(GroupChangesReported.of(PLUGIN_INTEGRATION_ID, List.of(join)));
      var recorded = recordingSteps();

      handler.handle(List.of(consumerRecord));

      assertEquals(
          List.of(List.of(new MembershipChanges(List.of(), Map.of(sourceId, List.of(join))))),
          recorded);
      verifyNoInteractions(registry, producer, rawDltProducer);
    }

    /**
     * The files a source's capability attached are linked with the batch's other records, before it
     * is published, though no mapper reads them.
     */
    @Test
    void handle_theFilesASourcesCapabilityAttachedAreLinkedWithTheBatch() {
      var sourceId = UUID.randomUUID();
      var consumerRecord = hostRecord(sourceId, OpencopMessageType.ATTACHMENTS_REPORTED);
      var attachments = List.of(new MediaAttachment(TRACKED_OBJECT_ID, "a".repeat(64)));
      when(objectMapper.readValue(consumerRecord.value(), AttachmentsReported.class))
          .thenReturn(AttachmentsReported.of(PLUGIN_INTEGRATION_ID, attachments));
      var fileAttachments = mock(ReportedFileAttachments.class);
      handler = routing().linkingFilesWith(fileAttachments).build();

      handler.handle(List.of(consumerRecord));

      verify(fileAttachments)
          .linkBatch(List.of(new ReportedFiles(sourceId, PLUGIN_INTEGRATION_ID, attachments)));
      verifyNoInteractions(registry, producer, rawDltProducer);
    }

    /** As with a mapper's, a change the host cannot record fails its own record only. */
    @Test
    void handle_anActionsReportTheHostCannotRecordIsDeadLetteredAlone() {
      var sourceId = UUID.randomUUID();
      var consumerRecord = hostRecord(sourceId, OpencopMessageType.GROUP_CHANGES_REPORTED);
      when(objectMapper.readValue(consumerRecord.value(), GroupChangesReported.class))
          .thenReturn(
              new GroupChangesReported(
                  PLUGIN_INTEGRATION_ID,
                  List.of(new GroupChangesReported.Change("retire", " ", null, null, null))));

      handler.handle(List.of(consumerRecord));

      verify(rawDltProducer).sendAll(any());
      verifyNoInteractions(membershipStore, registry, producer);
    }

    private static ConsumerRecord<String, byte[]> hostRecord(
        UUID sourceId, OpencopMessageType type) {
      var value = "{\"groupKey\":\"group-alpha\"}".getBytes(StandardCharsets.UTF_8);
      var consumerRecord =
          new ConsumerRecord<String, byte[]>(
              KafkaNaming.RAW_TOPIC, 0, 0L, sourceId.toString(), value);
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.SOURCE_ID.getName(),
              sourceId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.OPENCOP_TYPE.getName(),
              type.value().getBytes(StandardCharsets.UTF_8));
      return consumerRecord;
    }

    @Test
    void handle_killSwitchPublishesMappedObjectsUnkeyed() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of(trackedFeature(sourceId, TRACKED_OBJECT_ID))));
      var unkeyed = routing().unkeyed().build();

      unkeyed.handle(
          List.of(
              rawRecord(
                  KafkaNaming.RAW_TOPIC,
                  0,
                  0L,
                  sourceId.toString(),
                  rawBytes,
                  sourceId,
                  objectId)));

      var mappedCaptor = featureBatchCaptor();
      verify(producer).sendAll(mappedCaptor.capture());
      assertNull(onlyMessage(mappedCaptor.getValue()).key());
    }

    @Test
    void handle_rawBytesNoMapper_decodesWithSourceLookup() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {10, 20, 30};
      var feature = new Feature();

      // No CONTENT_KIND header, no MAPPER_ID header — this is the Connect CoT flow
      var consumerRecord =
          new ConsumerRecord<String, byte[]>(KafkaNaming.RAW_TOPIC, 0, 0L, null, rawBytes);
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.SOURCE_ID.getName(),
              sourceId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.OBJECT_ID.getName(),
              objectId.toString().getBytes(StandardCharsets.UTF_8));

      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of(feature)));

      handler.handle(List.of(consumerRecord));

      verifyNoInteractions(blobClient);
      verify(registry)
          .decodeAndMapRealTimeResult(eq(objectId), any(MappingProperties.class), eq(rawBytes));
      var mappedCaptor = featureBatchCaptor();
      verify(producer).sendAll(mappedCaptor.capture());
      assertEquals(List.of(feature), events(mappedCaptor.getValue()));
      verify(mappingObservability).observe(any(RealtimeMappingAttempt.class), any());
    }

    @Test
    void handle_structuredFailedAllObservesWithoutFeatureOrDltPublication() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {10};
      var consumerRecord =
          rawRecord(KafkaNaming.RAW_TOPIC, 2, 19L, null, rawBytes, sourceId, objectId);
      var result = failedResult();
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result);

      handler.handle(List.of(consumerRecord));

      verify(mappingObservability).observe(any(RealtimeMappingAttempt.class), eq(result));
      verify(mappingObservability, never()).observeThrown(any());
      verifyNoInteractions(producer, rawDltProducer);
    }

    @Test
    void handle_mapperHintUsesRichRealTimeApiNotImportApi() throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = UUID.randomUUID();
      var rawBytes = new byte[] {11};
      var consumerRecord =
          rawRecord(KafkaNaming.RAW_TOPIC, 0, 0L, null, rawBytes, sourceId, objectId);
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.MAPPER_ID.getName(),
              mapperId.toString().getBytes(StandardCharsets.UTF_8));
      when(registry.decodeAndMapRealTimeResult(
              eq(mapperId), eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of()));

      handler.handle(List.of(consumerRecord));

      verify(registry)
          .decodeAndMapRealTimeResult(
              eq(mapperId), eq(objectId), any(MappingProperties.class), eq(rawBytes));
      verify(registry, never()).decodeAndMapResult(any(), any(), any(), any());
    }

    @Test
    void handle_mapperHintedThrownDecodeRecordsThrownOutcomeAndRoutesToDlt() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = UUID.randomUUID();
      var rawBytes = new byte[] {12};
      var hinted = rawRecord(KafkaNaming.RAW_TOPIC, 1, 7L, "hinted", rawBytes, sourceId, objectId);
      hinted
          .headers()
          .add(
              OpencopKafkaHeaders.MAPPER_ID.getName(),
              mapperId.toString().getBytes(StandardCharsets.UTF_8));
      when(registry.decodeAndMapRealTimeResult(
              eq(mapperId), eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenThrow(new IllegalArgumentException("hinted decode failed"));

      handler.handle(List.of(hinted));

      var attemptCaptor = ArgumentCaptor.forClass(RealtimeMappingAttempt.class);
      verify(mappingObservability).observeThrown(attemptCaptor.capture());
      assertEquals(sourceId, attemptCaptor.getValue().resource().id());
      assertEquals(1, attemptCaptor.getValue().partition());
      assertEquals(7L, attemptCaptor.getValue().offset());
      verify(mappingObservability, never()).observe(any(), any());
      verify(rawDltProducer).sendAll(any(Collection.class));
      verifyNoInteractions(producer);
    }

    /**
     * A record imported into its source, rather than a layer, is decoded as the source's records
     * are, keeping what its mapper reports, but stays out of real-time mapping telemetry.
     */
    @Test
    void handle_emptyImportMarkerSkipsTelemetryAndKeepsTheMappersReports() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {12};
      var consumerRecord =
          rawRecord(KafkaNaming.RAW_TOPIC, 0, 0L, null, rawBytes, sourceId, objectId);
      consumerRecord.headers().add(OpencopKafkaHeaders.IMPORT_ID.getName(), new byte[0]);
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of()));

      handler.handle(List.of(consumerRecord));

      verify(registry)
          .decodeAndMapRealTimeResult(eq(objectId), any(MappingProperties.class), eq(rawBytes));
      verifyNoInteractions(mappingObservability, importRecords);
    }

    @Test
    void handle_validLayerMarkerSkipsTelemetryAndKeepsLegacyDecodePath() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {14};
      var consumerRecord =
          rawRecord(KafkaNaming.RAW_TOPIC, 0, 0L, null, rawBytes, sourceId, objectId);
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.LAYER_ID.getName(),
              UUID.randomUUID().toString().getBytes(StandardCharsets.UTF_8));
      when(registry.decodeAndMap(eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(List.of());

      handler.handle(List.of(consumerRecord));

      verify(registry).decodeAndMap(eq(objectId), any(MappingProperties.class), eq(rawBytes));
      verifyNoInteractions(mappingObservability);
    }

    @Test
    void handle_malformedImportMarkerCreatesExistingRecordLocalDltWithoutTelemetry() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {15};
      var consumerRecord =
          rawRecord(KafkaNaming.RAW_TOPIC, 0, 0L, null, rawBytes, sourceId, objectId);
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.IMPORT_ID.getName(),
              "not-a-uuid".getBytes(StandardCharsets.UTF_8));

      handler.handle(List.of(consumerRecord));

      verifyNoInteractions(registry, mappingObservability, producer);
      verify(rawDltProducer).sendAll(any(Collection.class));
    }

    @Test
    void handle_observerAndReporterFailureDoNotCreateDltOrPreventPublication() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {13};
      var feature = new Feature();
      var consumerRecord =
          rawRecord(KafkaNaming.RAW_TOPIC, 0, 0L, null, rawBytes, sourceId, objectId);
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of(feature)));
      doThrow(new IllegalStateException("observer failed"))
          .when(mappingObservability)
          .observe(any(), any());
      doThrow(new IllegalStateException("reporter failed"))
          .when(observationFailureReporter)
          .report(any());

      handler.handle(List.of(consumerRecord));

      verify(producer).sendAll(any(Collection.class));
      verifyNoInteractions(rawDltProducer);
    }

    @Test
    void handle_rawBytesNoMapper_sendsToDltWhenSourceResolvedDecodeFails() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {0x06, 0x0e, 0x2b, 0x34};

      // No CONTENT_KIND header, no MAPPER_ID header — Processor resolves the mapper from source.
      var consumerRecord =
          new ConsumerRecord<String, byte[]>(KafkaNaming.RAW_TOPIC, 0, 0L, "klv-key", rawBytes);
      consumerRecord
          .headers()
          .add(
              OpencopKafkaHeaders.SOURCE_ID.getName(),
              sourceId.toString().getBytes(StandardCharsets.UTF_8))
          .add(
              OpencopKafkaHeaders.OBJECT_ID.getName(),
              objectId.toString().getBytes(StandardCharsets.UTF_8));

      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenThrow(new IllegalArgumentException("KLV mapping unsupported"));

      handler.handle(List.of(consumerRecord));

      verifyNoInteractions(blobClient);
      verifyNoInteractions(producer);
      verify(registry)
          .decodeAndMapRealTimeResult(eq(objectId), any(MappingProperties.class), eq(rawBytes));
      var attemptCaptor = ArgumentCaptor.forClass(RealtimeMappingAttempt.class);
      verify(mappingObservability).observeThrown(attemptCaptor.capture());
      var attempt = attemptCaptor.getValue();
      assertEquals(RealtimeMappingEntry.RAW_REALTIME, attempt.ingress());
      assertEquals(MappingResourceKind.DATA_SOURCE, attempt.resource().kind());
      assertEquals(sourceId, attempt.resource().id());
      assertEquals(0, attempt.partition());
      assertEquals(0L, attempt.offset());
      verify(mappingObservability, never()).observe(any(), any());
      var dltCaptor = byteBatchCaptor();
      verify(rawDltProducer, times(1)).sendAll(dltCaptor.capture());

      BrokerMessage<byte[]> dltRecord = onlyMessage(dltCaptor.getValue());
      assertArrayEquals(consumerRecord.value(), dltRecord.event());
      assertEquals("klv-key", dltRecord.key());
      assertEquals(consumerRecord.topic(), dltRecord.headers().get("kafka_dlt-original-topic"));
      assertEquals("0", dltRecord.headers().get("kafka_dlt-original-partition"));
      assertEquals("0", dltRecord.headers().get("kafka_dlt-original-offset"));
      assertEquals(
          IllegalArgumentException.class.getName(),
          dltRecord.headers().get("kafka_dlt-exception-fqcn"));
      assertEquals(
          "KLV mapping unsupported", dltRecord.headers().get("kafka_dlt-exception-message"));
      assertEquals("RAW", dltRecord.headers().get(DeadLetterHeaders.STAGE));
      assertEquals("CONTROL_UNSUPPORTED", dltRecord.headers().get(DeadLetterHeaders.FAILURE_KIND));
    }

    @Test
    void handle_dropsRecordFromWriteOnlySourceWithoutDltOrTelemetry() {
      var writeOnlySourceId = UUID.randomUUID();
      var readSourceId = UUID.randomUUID();
      var droppedObjectId = UUID.randomUUID();
      var validObjectId = UUID.randomUUID();
      var droppedBytes = new byte[] {1};
      var validBytes = new byte[] {2};
      var feature = new Feature();
      var dropped =
          rawRecord(
              KafkaNaming.RAW_TOPIC,
              0,
              0L,
              "dropped",
              droppedBytes,
              writeOnlySourceId,
              droppedObjectId);
      var valid =
          rawRecord(KafkaNaming.RAW_TOPIC, 0, 1L, "valid", validBytes, readSourceId, validObjectId);
      when(registry.decodeAndMapRealTimeResult(
              eq(droppedObjectId), any(MappingProperties.class), eq(droppedBytes)))
          .thenThrow(new WriteOnlySourceException(writeOnlySourceId));
      when(registry.decodeAndMapRealTimeResult(
              eq(validObjectId), any(MappingProperties.class), eq(validBytes)))
          .thenReturn(result(List.of(feature)));

      handler.handle(List.of(dropped, valid));

      verifyNoInteractions(rawDltProducer);
      verify(mappingObservability, never()).observeThrown(any());
      var featureCaptor = featureBatchCaptor();
      verify(producer).sendAll(featureCaptor.capture());
      assertEquals(List.of(feature), events(featureCaptor.getValue()));
    }

    @Test
    void handle_thrownDecodeTelemetryFailureDoesNotBlockDltRouting() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {1};
      var consumerRecord =
          rawRecord(KafkaNaming.RAW_TOPIC, 0, 0L, null, rawBytes, sourceId, objectId);
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenThrow(new IllegalArgumentException("bad raw"));
      doThrow(new IllegalStateException("observer failed"))
          .when(mappingObservability)
          .observeThrown(any());
      doThrow(new IllegalStateException("reporter failed"))
          .when(observationFailureReporter)
          .report(any());

      handler.handle(List.of(consumerRecord));

      verify(rawDltProducer).sendAll(any(Collection.class));
      verifyNoInteractions(producer);
    }

    @Test
    void handle_publishesRawDltBeforeMappedFeaturesForMixedBatch() {
      var sourceId = UUID.randomUUID();
      var failedObjectId = UUID.randomUUID();
      var validObjectId = UUID.randomUUID();
      var failedBytes = new byte[] {1};
      var validBytes = new byte[] {2};
      var feature = new Feature();
      var failed =
          rawRecord(KafkaNaming.RAW_TOPIC, 0, 0L, "failed", failedBytes, sourceId, failedObjectId);
      var valid =
          rawRecord(KafkaNaming.RAW_TOPIC, 0, 1L, "valid", validBytes, sourceId, validObjectId);
      when(registry.decodeAndMapRealTimeResult(
              eq(failedObjectId), any(MappingProperties.class), eq(failedBytes)))
          .thenThrow(new IllegalArgumentException("bad raw"));
      when(registry.decodeAndMapRealTimeResult(
              eq(validObjectId), any(MappingProperties.class), eq(validBytes)))
          .thenReturn(result(List.of(feature)));

      handler.handle(List.of(failed, valid));

      InOrder order = inOrder(rawDltProducer, producer);
      order.verify(rawDltProducer).sendAll(any(Collection.class));
      order.verify(producer).sendAll(any(Collection.class));
    }

    @Test
    void handle_routesFeatureSerializationFailureToRawDltWithoutBlockingValidRecords() {
      var sourceId = UUID.randomUUID();
      var failedObjectId = UUID.randomUUID();
      var validObjectId = UUID.randomUUID();
      var failedBytes = new byte[] {1};
      var validBytes = new byte[] {2};
      var failedFeature = new Feature();
      var recursiveProperty = new LinkedHashMap<String, Object>();
      recursiveProperty.put("self", recursiveProperty);
      failedFeature.setProperty("bad", recursiveProperty);
      var validFeature = new Feature();
      var failed =
          rawRecord(KafkaNaming.RAW_TOPIC, 3, 29L, "failed", failedBytes, sourceId, failedObjectId);
      var valid =
          rawRecord(KafkaNaming.RAW_TOPIC, 3, 30L, "valid", validBytes, sourceId, validObjectId);
      var failedResult = result(List.of(failedFeature));
      var validResult = result(List.of(validFeature));
      when(registry.decodeAndMapRealTimeResult(
              eq(failedObjectId), any(MappingProperties.class), eq(failedBytes)))
          .thenReturn(failedResult);
      when(registry.decodeAndMapRealTimeResult(
              eq(validObjectId), any(MappingProperties.class), eq(validBytes)))
          .thenReturn(validResult);
      handler = routing().readingEnvelopesWith(new ObjectMapper()).build();

      handler.handle(List.of(failed, valid));

      var dltCaptor = byteBatchCaptor();
      var mappedCaptor = featureBatchCaptor();
      var attemptCaptor = ArgumentCaptor.forClass(RealtimeMappingAttempt.class);
      InOrder order = inOrder(mappingObservability, rawDltProducer, producer);
      order.verify(mappingObservability).observe(attemptCaptor.capture(), eq(failedResult));
      order.verify(rawDltProducer).sendAll(dltCaptor.capture());
      order.verify(producer).sendAll(mappedCaptor.capture());
      var attempt = attemptCaptor.getValue();
      assertEquals(RealtimeMappingEntry.RAW_REALTIME, attempt.ingress());
      assertEquals(MappingResourceKind.DATA_SOURCE, attempt.resource().kind());
      assertEquals(sourceId, attempt.resource().id());
      assertEquals(3, attempt.partition());
      assertEquals(29L, attempt.offset());
      BrokerMessage<byte[]> dltRecord = onlyMessage(dltCaptor.getValue());
      assertArrayEquals(failed.value(), dltRecord.event());
      assertEquals("failed", dltRecord.key());
      assertEquals(List.of(validFeature), events(mappedCaptor.getValue()));
    }

    @Test
    void handle_routesInvalidDecoderDiagnosticToRawDltAfterObservation() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var payload = new byte[] {1};
      var consumerRecord =
          rawRecord(KafkaNaming.RAW_TOPIC, 3, 29L, "invalid", payload, sourceId, objectId);
      var result = invalidDecoderResult();
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(payload)))
          .thenReturn(result);

      handler.handle(List.of(consumerRecord));

      verify(mappingObservability).observe(any(RealtimeMappingAttempt.class), eq(result));
      verify(rawDltProducer).sendAll(any(Collection.class));
      verifyNoInteractions(producer);
    }

    @Test
    void handle_routesRealCotDecoderOutcomesThroughTheManualDltSeam() {
      assumeCotDecoderPresent();
      var sourceId = UUID.randomUUID();
      INGRESS_REGISTRY_CONTEXT.run(
          context -> {
            var payloadMapper =
                context.getBean(IngressMapperContributions.class).mappers().stream()
                    .filter(mapper -> "COT".equals(mapper.name()))
                    .findFirst()
                    .orElseThrow();
            when(context.getBean(MapperProfileService.class).findLatestForSource(sourceId))
                .thenReturn(Optional.of(mapperProfile(payloadMapper)));
            var actualProducer = mock(MessageBrokerProducer.class);
            var actualDltProducer = mock(MessageBrokerProducer.class);
            var actualObservability = mock(RealtimeMappingOutcomeObservability.class);
            var actualHandler =
                MapRawToGeoHandlerFixture.handler()
                    .decodingWith(context.getBean(EventDecoderRegistry.class))
                    .publishingTo(actualProducer)
                    .deadLetteringTo(actualDltProducer)
                    .observedBy(actualObservability, mock(MappingObservationFailureReporter.class))
                    .recordingGroupChangesIn(membershipStore)
                    .recordingTasksIn(taskStore)
                    .build();
            var topic = KafkaNaming.RAW_TOPIC;
            var control =
                rawRecord(
                    topic,
                    3,
                    27L,
                    "control",
                    CONTROL_COT.getBytes(StandardCharsets.UTF_8),
                    sourceId,
                    UUID.randomUUID());
            var unsupported =
                rawRecord(
                    topic,
                    3,
                    28L,
                    "unsupported",
                    UNSUPPORTED_COT.getBytes(StandardCharsets.UTF_8),
                    sourceId,
                    UUID.randomUUID());
            var invalid =
                rawRecord(
                    topic,
                    3,
                    29L,
                    "invalid",
                    INVALID_COT.getBytes(StandardCharsets.UTF_8),
                    sourceId,
                    UUID.randomUUID());

            actualHandler.handle(List.of(control, unsupported, invalid));

            verifyNoInteractions(actualProducer);
            var dltMessages = byteBatchCaptor();
            verify(actualDltProducer).sendAll(dltMessages.capture());
            var dltMessage = onlyMessage(dltMessages.getValue());
            assertEquals("invalid", dltMessage.key());
            assertArrayEquals(invalid.value(), dltMessage.event());
            assertEquals(
                "INVALID_MAPPING", dltMessage.headers().get(DeadLetterHeaders.DIAGNOSTIC_CATEGORY));
            assertEquals(
                "point.lat|point.lon",
                dltMessage.headers().get(DeadLetterHeaders.DIAGNOSTIC_FIELD));
            var results = ArgumentCaptor.forClass(DecodedMappingResult.class);
            verify(actualObservability, times(3)).observe(any(), results.capture());
            assertEquals(
                DecodedOutputDisposition.ACCEPTED_NO_OUTPUT,
                results.getAllValues().get(0).disposition());
            assertEquals(
                DecodedOutputDisposition.ACCEPTED_NO_OUTPUT,
                results.getAllValues().get(1).disposition());
            assertEquals(
                "UNSUPPORTED_COT_TYPE",
                results.getAllValues().get(1).diagnostics().getFirst().code());
            assertEquals(
                DecodedOutputDisposition.INVALID_MAPPING,
                results.getAllValues().get(2).disposition());
            assertEquals(
                "INVALID_COT_MAPPING",
                results.getAllValues().get(2).diagnostics().getFirst().code());
            assertEquals(
                "point.lat|point.lon",
                results.getAllValues().get(2).diagnostics().getFirst().context().get("field"));
          });
    }

    @Test
    void handle_throwsWhenRawDltPublishingThrowsAndDoesNotPublishMappedFeatures() {
      var sourceId = UUID.randomUUID();
      var failedObjectId = UUID.randomUUID();
      var validObjectId = UUID.randomUUID();
      var failedBytes = new byte[] {1};
      var validBytes = new byte[] {2};
      var feature = new Feature();
      var failed =
          rawRecord(KafkaNaming.RAW_TOPIC, 0, 0L, "failed", failedBytes, sourceId, failedObjectId);
      var valid =
          rawRecord(KafkaNaming.RAW_TOPIC, 0, 1L, "valid", validBytes, sourceId, validObjectId);
      when(registry.decodeAndMapRealTimeResult(
              eq(failedObjectId), any(MappingProperties.class), eq(failedBytes)))
          .thenThrow(new IllegalArgumentException("bad raw"));
      when(registry.decodeAndMapRealTimeResult(
              eq(validObjectId), any(MappingProperties.class), eq(validBytes)))
          .thenReturn(result(List.of(feature)));
      doThrow(new IllegalStateException("dlt publish failed"))
          .when(rawDltProducer)
          .sendAll(any(Collection.class));

      assertThrows(IllegalStateException.class, () -> handler.handle(List.of(failed, valid)));

      verify(rawDltProducer).sendAll(any(Collection.class));
      verify(producer, never()).sendAll(any(Collection.class));
    }

    @Test
    void handle_throwsWhenMappedFeaturePublishingThrows() {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var rawBytes = new byte[] {10};
      var feature = new Feature();
      var consumerRecord =
          rawRecord(KafkaNaming.RAW_TOPIC, 0, 0L, "key", rawBytes, sourceId, objectId);
      when(registry.decodeAndMapRealTimeResult(
              eq(objectId), any(MappingProperties.class), eq(rawBytes)))
          .thenReturn(result(List.of(feature)));
      doThrow(new IllegalStateException("mapped publish failed"))
          .when(producer)
          .sendAll(any(Collection.class));

      assertThrows(IllegalStateException.class, () -> handler.handle(List.of(consumerRecord)));

      verifyNoInteractions(rawDltProducer);
      verify(producer).sendAll(any(Collection.class));
    }

    /**
     * A file the store fails to read is not proven faulty: its record is dead-lettered alone, as an
     * infrastructure failure to replay once the store is back, and the batch's live records go on.
     */
    @Test
    void handle_importEnvelopeTheStoreFailsToReadIsDeadLetteredAloneAsInfrastructure()
        throws Exception {
      var sourceId = UUID.randomUUID();
      var objectId = UUID.randomUUID();
      var mapperId = UUID.randomUUID();
      var importId = UUID.randomUUID();
      var blobKey = "imports/missing.csv";
      var envelopeJson = "{\"blobKey\":\"" + blobKey + "\",\"filename\":\"missing.csv\"}";
      var consumerRecord =
          importRecord(
              sourceId,
              objectId,
              mapperId,
              importId,
              envelopeJson.getBytes(StandardCharsets.UTF_8));
      var envelope = new ImportEnvelope(blobKey, "missing.csv", null, null);
      when(objectMapper.readValue(consumerRecord.value(), ImportEnvelope.class))
          .thenReturn(envelope);
      when(blobClient.download(blobKey)).thenThrow(new IllegalStateException("blob unavailable"));
      when(blobClient.exists(blobKey)).thenReturn(true);

      handler.handle(List.of(consumerRecord, liveRecordOf(sourceId)));

      assertDeadLetteredAloneAsInfrastructure(consumerRecord);
      assertOnlyTheLiveObjectIsPublished();
    }

    /**
     * A file deleted before its import was mapped, as a connection's file is once its owner deletes
     * it, will never be read: its record fails alone rather than holding the batch back.
     */
    @Test
    void handle_importEnvelopeWhoseBlobIsGoneIsDeadLetteredAlone() throws Exception {
      var sourceId = UUID.randomUUID();
      var blobKey = "connection-files/gone";
      var envelopeJson = "{\"blobKey\":\"" + blobKey + "\"}";
      var consumerRecord =
          importRecord(
              sourceId,
              UUID.randomUUID(),
              UUID.randomUUID(),
              UUID.randomUUID(),
              envelopeJson.getBytes(StandardCharsets.UTF_8));
      when(objectMapper.readValue(consumerRecord.value(), ImportEnvelope.class))
          .thenReturn(new ImportEnvelope(blobKey, null, null, null));
      when(blobClient.download(blobKey)).thenThrow(new IllegalStateException("blob not found"));
      when(blobClient.exists(blobKey)).thenReturn(false);

      handler.handle(List.of(consumerRecord));

      verify(rawDltProducer).sendAll(any());
      verifyNoInteractions(producer);
    }

    // The mapperId-with-raw-bytes path (CONTENT_KIND absent, MAPPER_ID present) has no active
    // producer. MAPPER_ID remains a decoder hint for raw byte flows. If a producer is added for
    // this path, verify registry.decodeAndMap(mapperId, objectId, props, message.value()) receives
    // the raw message bytes without downloading a blob.
  }

  /** The object's stored revision again, as an event that is already stale. */
  private static void assertStaleRevisionOf(String objectId, Feature revision) {
    var properties = OpenCopPropertiesParser.readFromFeature(revision);
    assertEquals(objectId, properties.getObjectId());
    assertNotNull(properties.getTimestampz().getStale());
  }

  private static Feature trackedFeature(UUID sourceId, String objectId) {
    OpenCopProperties props = new OpenCopProperties();
    props.setSource(sourceId);
    props.setObjectId(objectId);
    Feature feature = new Feature();
    feature.setProperty("opencop", props);
    return feature;
  }

  /** A feature the mapper pointed at where Core serves the icon. */
  private static Feature featureWithIcon(BundledIcon icon) {
    OpenCopProperties props = new OpenCopProperties();

    Element element = new MediaIconElement.Builder().href(IconUrls.of(icon)).build();
    props.setElement(element);
    Feature feature = new Feature();
    feature.setProperty("opencop", props);
    return feature;
  }

  private static Feature featureWithSymbol(String symbol) {
    OpenCopProperties props = new OpenCopProperties();

    Element element = new Element.Builder().type(ElementTypes.SYMBOL).put("symbol", symbol).build();
    props.setElement(element);
    Feature feature = new Feature();
    feature.setProperty("opencop", props);
    return feature;
  }

  /** What the handler logs, and what it logs mapping an imported file. */
  private static ListAppender<ILoggingEvent> attachAppender() {
    ListAppender<ILoggingEvent> appender = new ListAppender<>();
    appender.start();
    for (var logged : LOGGED) {
      ((Logger) LoggerFactory.getLogger(logged)).addAppender(appender);
    }
    return appender;
  }

  private static void detachAppender(ListAppender<ILoggingEvent> appender) {
    for (var logged : LOGGED) {
      ((Logger) LoggerFactory.getLogger(logged)).detachAppender(appender);
    }
    appender.stop();
  }

  private static final List<Class<?>> LOGGED =
      List.of(MapRawToGeoHandler.class, ImportedFileMapping.class, OrphanHideBatch.class);

  private static ConsumerRecord<String, byte[]> rawRecord(
      String topic,
      int partition,
      long offset,
      String key,
      byte[] value,
      UUID sourceId,
      UUID objectId) {
    var consumerRecord = new ConsumerRecord<String, byte[]>(topic, partition, offset, key, value);
    consumerRecord
        .headers()
        .add(
            OpencopKafkaHeaders.SOURCE_ID.getName(),
            sourceId.toString().getBytes(StandardCharsets.UTF_8))
        .add(
            OpencopKafkaHeaders.OBJECT_ID.getName(),
            objectId.toString().getBytes(StandardCharsets.UTF_8));
    return consumerRecord;
  }

  private static ConsumerRecord<String, byte[]> importRecord(
      UUID sourceId, UUID objectId, UUID mapperId, UUID importId, byte[] value) {
    var consumerRecord =
        rawRecord(KafkaNaming.RAW_TOPIC, 0, 0L, "import-key", value, sourceId, objectId);
    consumerRecord
        .headers()
        .add(
            OpencopKafkaHeaders.IMPORT_ID.getName(),
            importId.toString().getBytes(StandardCharsets.UTF_8))
        .add(
            OpencopKafkaHeaders.MAPPER_ID.getName(),
            mapperId.toString().getBytes(StandardCharsets.UTF_8))
        .add(
            OpencopKafkaHeaders.CONTENT_KIND.getName(),
            ImportEnvelope.CONTENT_KIND.getBytes(StandardCharsets.UTF_8));
    return consumerRecord;
  }

  @SuppressWarnings({"unchecked", "rawtypes"})
  private static ArgumentCaptor<Collection<BrokerMessage<Feature>>> featureBatchCaptor() {
    return ArgumentCaptor.forClass(Collection.class);
  }

  @SuppressWarnings({"unchecked", "rawtypes"})
  private static ArgumentCaptor<Collection<BrokerMessage<byte[]>>> byteBatchCaptor() {
    return ArgumentCaptor.forClass(Collection.class);
  }

  private static <T> BrokerMessage<T> onlyMessage(Collection<BrokerMessage<T>> messages) {
    assertEquals(1, messages.size());
    return messages.iterator().next();
  }

  private static <T> List<T> events(Collection<BrokerMessage<T>> messages) {
    return messages.stream().map(BrokerMessage::event).toList();
  }

  private static DecodedMappingResult result(List<Feature> features) {
    return DecodedMappingResult.fromFeatures(UUID.randomUUID(), 1, "test", features);
  }

  private static DecodedMappingResult failedResult() {
    var mapperId = UUID.randomUUID();
    return DecodedMappingResult.fromMappingResponse(
        mapperId,
        1,
        "dynamic",
        new MappingResponse(
            mapperId,
            null,
            List.of(),
            List.of(new MappingError(null, "ON_MISSING_ERROR", "ignored", List.of(), null)),
            List.of()));
  }

  private static DecodedMappingResult invalidDecoderResult() {
    return DecodedMappingResult.invalidMapping(
        UUID.randomUUID(),
        1,
        "COT",
        new MappingDiagnostic(
            "INVALID_COT_MAPPING",
            MappingDiagnosticSeverity.ERROR,
            "CoT requires a point",
            Map.of("field", "point")));
  }

  /**
   * Lets the membership store record what it is asked to, every source live and bound to the plugin
   * integration, and keeps the steps. The store reports that member lists ended these memberships
   * of objects they left out, asking to hide those orphaned.
   */
  private List<List<MembershipChanges>> recordingSteps(MembershipChange... leftOutToHide) {
    var recorded = new ArrayList<List<MembershipChanges>>();
    when(membershipStore.recordSteps(any(), any()))
        .thenAnswer(
            invocation -> {
              Set<UUID> sources = invocation.getArgument(0);
              ObjectGroupMembershipStore.BatchSteps steps = invocation.getArgument(1);
              var held = new HashMap<UUID, Optional<HeldConnection>>();
              sources.forEach(
                  source ->
                      held.put(
                          source, Optional.of(new HeldConnection(false, PLUGIN_INTEGRATION_ID))));
              recorded.add(steps.given(held));
              var stepsTaken =
                  leftOutToHide.length == 0
                      ? List.<RecordedStep>of()
                      : List.of(new RecordedStep(List.of(), List.of(), List.of(leftOutToHide)));
              return new RecordedSteps(stepsTaken, List.of(), List.of(), Map.of());
            });
    return recorded;
  }

  /**
   * Lets the membership store record what it is asked to, every source live and bound to the plugin
   * integration, and finds every object the batch asked to hide orphaned, with the revision stored
   * of it, if any.
   *
   * @return the membership steps each batch recorded
   */
  private List<List<MembershipChanges>> orphaningEveryRequest(MembershipChange... leftOutToHide) {
    var steps = recordingSteps(leftOutToHide);
    when(orphanedObjects.orphaned(any()))
        .thenAnswer(
            invocation -> {
              Map<UUID, Set<String>> asked = invocation.getArgument(0);
              var orphaned = new HashMap<UUID, OrphanedObjects>();
              asked.forEach(
                  (sourceId, objectIds) ->
                      orphaned.put(
                          sourceId,
                          new OrphanedObjects(
                              objectIds, storedOrphans.getOrDefault(sourceId, Map.of()))));
              return orphaned;
            });
    return steps;
  }

  /**
   * Answers the import record's writes with every source live and bound to the plugin integration,
   * as the write guard holds them, and keeps what each batch asked to write.
   */
  private List<ImportRecordWrites> recordingImportWrites() {
    var written = new ArrayList<ImportRecordWrites>();
    doAnswer(
            invocation -> {
              Set<UUID> sources = invocation.getArgument(0);
              ImportRecordStore.BatchWrites writes = invocation.getArgument(1);
              var held = new HashMap<UUID, Optional<HeldConnection>>();
              sources.forEach(
                  source ->
                      held.put(
                          source, Optional.of(new HeldConnection(false, PLUGIN_INTEGRATION_ID))));
              written.add(writes.given(held));
              return null;
            })
        .when(importRecords)
        .recordWrites(any(), any());
    return written;
  }

  /** The objects one import recorded, and nothing forgotten. */
  private static ImportRecordWrites recording(UUID sourceId, UUID importId, String objectId) {
    return new ImportRecordWrites(
        Set.of(), Map.of(new ImportKey(sourceId, importId), Set.of(objectId)));
  }

  /** Every mapper is one the integration contributes. */
  private void givenEveryMapperOf(UUID integrationId) {
    when(mapperProfiles.findLatest(any()))
        .thenReturn(Optional.of(MapperProfile.builder().withIntegrationId(integrationId).build()));
  }

  /** The mapper is one the plugin integration contributes. */
  private void givenMapperOfThePluginIntegration(UUID mapperId) {
    when(mapperProfiles.findLatest(mapperId))
        .thenReturn(
            Optional.of(
                MapperProfile.builder()
                    .withId(mapperId)
                    .withIntegrationId(PLUGIN_INTEGRATION_ID)
                    .build()));
  }

  private static MapperProfile mapperProfile(PayloadIngressMapper<?> mapper) {
    return MapperProfile.builder()
        .withId(mapper.id())
        .withName(mapper.name())
        .withDescription(mapper.description())
        .withEditable(false)
        .withIntegrationId(PLUGIN_INTEGRATION_ID)
        .withVersion(mapper.version())
        .withArchived(false)
        .build();
  }

  @Configuration(proxyBeanMethods = false)
  @EnableIntegrationCapabilities(
      supported = INGRESS_MAPPING,
      rejected = {
        EGRESS_MAPPING,
        CONNECTION_MAPPING,
        INTEGRATION_IDENTITY,
        CONNECTION_SCHEMA,
        CONNECTION_SETTINGS,
        CONNECTION_BEHAVIOR,
        CONNECTION_INPUT,
        GEOCODING,
        CONNECTION_EXTENSION
      })
  @ComponentScan(
      basePackageClasses = EventDecoderRegistry.class,
      useDefaultFilters = false,
      includeFilters =
          @ComponentScan.Filter(
              type = FilterType.ASSIGNABLE_TYPE,
              classes = EventDecoderRegistry.class))
  static class IngressRegistryConfig {

    @Bean
    SelectedPluginMapper selectedPluginMapper() {
      return new SelectedPluginMapper();
    }

    @Bean
    IntegrationIngressMappers selectedPluginMappers(SelectedPluginMapper selectedPluginMapper) {
      return new IntegrationIngressMappers(
          new TestIntegration(PLUGIN_INTEGRATION_ID, "Test integration", "Test integration"),
          List.of(selectedPluginMapper));
    }

    @Bean
    MapperProfileService mapperProfileService() {
      return mock(MapperProfileService.class);
    }

    @Bean
    MapperFacade mapperFacade() {
      return mock(MapperFacade.class);
    }
  }

  /** A bundled icon of that id and size, named by its own path. */
  private static BundledIcon bundledIcon(UUID mediaId, Integer widthPx, Integer heightPx) {
    return new BundledIcon(
        "icons/icon.png", mediaId, "image/png", new byte[] {1}, widthPx, heightPx);
  }

  /** The URL its mapper reported for the tracked object, as the source's one report. */
  private static List<ReportedUrls> reported(UUID sourceId, String url) {
    return List.of(
        new ReportedUrls(
            sourceId, PLUGIN_INTEGRATION_ID, List.of(new UrlAttachment(TRACKED_OBJECT_ID, url))));
  }
}
