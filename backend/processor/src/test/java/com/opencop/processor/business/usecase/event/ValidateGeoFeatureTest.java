// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.sdk.ports.gateway.broker.BrokerMessage;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.technical.model.opencop.OpenCopProperties;
import com.opencop.core.sdk.technical.model.opencop.Timestampz;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import com.opencop.processor.business.model.event.EventEnvelope;
import com.opencop.processor.business.policy.event.StorableObjectIdPolicy;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.geojson.Feature;
import org.geojson.Point;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.slf4j.LoggerFactory;

class ValidateGeoFeatureTest {

  @SuppressWarnings("unchecked")
  private final MessageBrokerProducer<Feature> producer = mock(MessageBrokerProducer.class);

  private ValidateGeoFeature validator;

  @BeforeEach
  void setUp() {
    validator = new ValidateGeoFeature(producer, true);
  }

  @Test
  void validate_filtersNullIsland_ceUnknownAtOrigin() {
    Feature feature = featureAtPosition("9999999.0", 0.0, 0.0);

    validator.validate(List.of(EventEnvelope.of(feature)));

    verify(producer, never()).sendAll(any());
  }

  @Test
  void validate_passesEventWithValidCe() {
    Feature feature = featureAtPosition("6.7", 40.0, -100.0);

    validator.validate(List.of(EventEnvelope.of(feature)));

    assertEquals(List.of(feature), publishedFeatures());
  }

  @Test
  void validate_passesMarkerWithUnknownCeAtRealPosition() {
    Feature feature = featureAtPosition("9999999.0", 40.0, -100.0);

    validator.validate(List.of(EventEnvelope.of(feature)));

    assertEquals(List.of(feature), publishedFeatures());
  }

  @Test
  void validate_passesEventWithNoCeAttribute() {
    Map<String, String> attributes = new LinkedHashMap<>();
    attributes.put("type", "a-f-G-U-C");
    Feature feature = featureWithAttributes(attributes, 40.0, -100.0);

    validator.validate(List.of(EventEnvelope.of(feature)));

    assertEquals(List.of(feature), publishedFeatures());
  }

  @Test
  void validate_passesEventWithNoOpencop() {
    Feature feature = new Feature();

    validator.validate(List.of(EventEnvelope.of(feature)));

    assertEquals(List.of(feature), publishedFeatures());
  }

  @Test
  void validate_doesNotPublishEmptyInput() {
    validator.validate(List.of());

    verify(producer, never()).sendAll(any());
  }

  @Test
  void validate_defaultsMissingStartAtBeforePublishingToValidatedTopic() {
    long time = System.currentTimeMillis() - 1_000;
    Feature feature =
        OpenCopPropertiesParser.writeToFeature(
            new OpenCopProperties.Builder()
                .id(UUID.randomUUID())
                .objectId("event-1")
                .source(UUID.randomUUID())
                .kind("track")
                .timestampz(new Timestampz(time, 0, time + 60_000))
                .build(),
            new Point(-100.0, 40.0));

    validator.validate(List.of(EventEnvelope.of(feature)));

    var properties = OpenCopPropertiesParser.readFromFeature(feature);
    assertEquals(List.of(feature), publishedFeatures());
    assertEquals(time, properties.getTimestampz().getStart());
  }

  @Test
  void validate_mixedBatch_onlyFiltersNullIsland() {
    Feature valid = featureAtPosition("6.7", 40.0, -100.0);
    Feature nullIsland = featureAtPosition("9999999.0", 0.0, 0.0);
    Feature markerUnknownCe = featureAtPosition("9999999.0", 40.0, -100.0);

    validator.validate(
        List.of(
            EventEnvelope.of(valid),
            EventEnvelope.of(nullIsland),
            EventEnvelope.of(markerUnknownCe)));

    assertEquals(List.of(valid, markerUnknownCe), publishedFeatures());
  }

  @Test
  void validate_forwardsEnvelopeMetadataOnRepublish() {
    Feature feature = featureAtPosition("6.7", 40.0, -100.0);
    var metadata = Map.of("opencop-provenance-ingress-id", "topic:0:99");

    validator.validate(List.of(new EventEnvelope<>(feature, metadata)));

    assertEquals(List.of(metadata), publishedHeaders());
  }

  @Test
  void validate_dropsMetadataOfARejectedFeature() {
    Feature valid = featureAtPosition("6.7", 40.0, -100.0);
    Feature nullIsland = featureAtPosition("9999999.0", 0.0, 0.0);

    validator.validate(
        List.of(
            new EventEnvelope<>(valid, Map.of("opencop-provenance-ingress-id", "kept")),
            new EventEnvelope<>(nullIsland, Map.of("opencop-provenance-ingress-id", "dropped"))));

    // Rejecting a feature must take its provenance with it, or a feature that never persisted
    // would still contribute to anything derived from provenance downstream.
    assertEquals(List.of(Map.of("opencop-provenance-ingress-id", "kept")), publishedHeaders());
  }

  @Test
  void validate_dropsAFeatureWhoseObjectIdIsTooLongToStore_andKeepsTheRestOfTheBatch() {
    var source = UUID.randomUUID();
    Feature valid = featureWithIdentity(source, "event-1");
    Feature tooLong =
        featureWithIdentity(source, "x".repeat(StorableObjectIdPolicy.MAX_LENGTH + 1));

    validator.validate(List.of(EventEnvelope.of(valid), EventEnvelope.of(tooLong)));

    assertEquals(List.of(valid), publishedFeatures());
  }

  /** Every later stage reads a Point's coordinates, so one without them would fail the batch. */
  @Test
  void validate_dropsAPointWithoutCoordinates_andKeepsTheRestOfTheBatch() {
    var source = UUID.randomUUID();
    Feature valid = featureWithIdentity(source, "event-1");
    Feature nowhere = featureWithIdentity(source, "event-2");
    nowhere.setGeometry(new Point());

    validator.validate(List.of(EventEnvelope.of(nowhere), EventEnvelope.of(valid)));

    assertEquals(List.of(valid), publishedFeatures());
  }

  @Test
  void validate_dropsAFeatureWhoseObjectIdHoldsANulCharacter() {
    Feature withNul = featureWithIdentity(UUID.randomUUID(), "event\u00001");

    validator.validate(List.of(EventEnvelope.of(withNul)));

    verify(producer, never()).sendAll(any());
  }

  @Test
  void validate_passesAnObjectIdOfTheMostCharactersStored() {
    Feature longest =
        featureWithIdentity(UUID.randomUUID(), "x".repeat(StorableObjectIdPolicy.MAX_LENGTH));

    validator.validate(List.of(EventEnvelope.of(longest)));

    assertEquals(List.of(longest), publishedFeatures());
  }

  @Test
  void validate_warnsOfADroppedObjectIdWithItsSourceAndLength_withoutLoggingItInFull() {
    var source = UUID.randomUUID();
    var objectId = "line\nforged" + "x".repeat(300);
    var logs = attachAppender();
    try {
      validator.validate(List.of(EventEnvelope.of(featureWithIdentity(source, objectId))));
    } finally {
      detachAppender(logs);
    }

    assertEquals(1, logs.list.size());
    var warning = logs.list.getFirst();
    assertEquals(Level.WARN, warning.getLevel());
    var line = warning.getFormattedMessage();
    assertTrue(line.contains("source=" + source), line);
    assertTrue(line.contains("objectId of " + objectId.length() + " characters"), line);
    assertTrue(line.contains("starting 'line?forged"), line);
    assertTrue(
        line.endsWith("is longer than " + StorableObjectIdPolicy.MAX_LENGTH + " characters"));
    assertFalse(
        line.contains(objectId.substring(0, ValidateGeoFeature.LOGGED_OBJECT_ID_LENGTH + 1)));
  }

  private static ListAppender<ILoggingEvent> attachAppender() {
    Logger logger = (Logger) LoggerFactory.getLogger(ValidateGeoFeature.class);
    ListAppender<ILoggingEvent> appender = new ListAppender<>();
    appender.start();
    logger.addAppender(appender);
    return appender;
  }

  private static void detachAppender(ListAppender<ILoggingEvent> appender) {
    Logger logger = (Logger) LoggerFactory.getLogger(ValidateGeoFeature.class);
    logger.detachAppender(appender);
    appender.stop();
  }

  private static Feature featureAtPosition(String ce, double lat, double lon) {
    Map<String, String> attributes = new LinkedHashMap<>();
    attributes.put("type", "a-f-G-U-C");
    attributes.put("ce", ce);
    return featureWithAttributes(attributes, lat, lon);
  }

  private static Feature featureWithAttributes(
      Map<String, String> attributes, double lat, double lon) {
    Map<String, Object> opencop = new LinkedHashMap<>();
    opencop.put("attributes", attributes);
    Feature feature = new Feature();
    feature.setProperty("opencop", opencop);
    feature.setGeometry(new Point(lon, lat));
    return feature;
  }

  @Test
  void validate_keysPublishesByCanonicalSourceObjectIdentity() {
    var source = UUID.randomUUID();
    Feature feature = featureWithIdentity(source, "event-1");

    validator.validate(List.of(EventEnvelope.of(feature)));

    assertEquals(source + ":event-1", publishedKeys().get(0));
  }

  @Test
  void validate_publishesUnkeyedWhenFeatureLacksStableIdentity() {
    Feature feature = featureAtPosition("6.7", 40.0, -100.0);

    validator.validate(List.of(EventEnvelope.of(feature)));

    assertNull(publishedKeys().get(0));
  }

  @Test
  void validate_killSwitchPublishesUnkeyedDespiteIdentity() {
    var unkeyed = new ValidateGeoFeature(producer, false);
    Feature feature = featureWithIdentity(UUID.randomUUID(), "event-1");

    unkeyed.validate(List.of(EventEnvelope.of(feature)));

    assertNull(publishedKeys().get(0));
  }

  private static Feature featureWithIdentity(UUID source, String objectId) {
    long time = System.currentTimeMillis() - 1_000;
    return OpenCopPropertiesParser.writeToFeature(
        new OpenCopProperties.Builder()
            .id(UUID.randomUUID())
            .objectId(objectId)
            .source(source)
            .kind("track")
            .timestampz(new Timestampz(time, 0, time + 60_000))
            .build(),
        new Point(-100.0, 40.0));
  }

  private List<Feature> publishedFeatures() {
    var captor = brokerMessageBatchCaptor();
    verify(producer).sendAll(captor.capture());
    return captor.getValue().stream().map(BrokerMessage::event).toList();
  }

  private List<Map<String, String>> publishedHeaders() {
    var captor = brokerMessageBatchCaptor();
    verify(producer).sendAll(captor.capture());
    return captor.getValue().stream().map(BrokerMessage::headers).toList();
  }

  private List<String> publishedKeys() {
    var captor = brokerMessageBatchCaptor();
    verify(producer).sendAll(captor.capture());
    return captor.getValue().stream().map(BrokerMessage::key).toList();
  }

  @SuppressWarnings({"unchecked", "rawtypes"})
  private static ArgumentCaptor<Collection<BrokerMessage<Feature>>> brokerMessageBatchCaptor() {
    return ArgumentCaptor.forClass(Collection.class);
  }
}
