// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.processor.business.usecase.event;

import com.opencop.core.sdk.business.policy.event.EventPartitionKeyPolicy;
import com.opencop.core.sdk.ports.gateway.broker.BrokerMessage;
import com.opencop.core.sdk.ports.gateway.broker.MessageBrokerProducer;
import com.opencop.core.sdk.technical.model.opencop.OpenCopProperties;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import com.opencop.processor.business.model.event.EventEnvelope;
import com.opencop.processor.business.policy.event.StorableObjectIdPolicy;
import com.opencop.processor.ports.business.usecase.event.ValidateEvent;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import org.geojson.Feature;
import org.geojson.Point;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class ValidateGeoFeature implements ValidateEvent<Feature> {

  private static final Logger log = LoggerFactory.getLogger(ValidateGeoFeature.class);

  /**
   * CoT circular error value indicating unknown position (~10,000 km, exceeds Earth's radius). See
   * "Avoiding Implicit Information" in the MITRE CoT Developer's Guide (ADA637348).
   *
   * @see <a href="https://apps.dtic.mil/sti/citations/ADA637348">The Developer's Guide to Cursor on
   *     Target (MITRE)</a>
   */
  static final double UNKNOWN_CE = 9999999;

  /** How much of an objectId that cannot be stored its warning shows. */
  static final int LOGGED_OBJECT_ID_LENGTH = 64;

  private static final Pattern CONTROL_CHARACTER = Pattern.compile("\\p{Cntrl}");

  private final MessageBrokerProducer<Feature> producer;
  private final boolean keyedPublish;

  public ValidateGeoFeature(final MessageBrokerProducer<Feature> producer, boolean keyedPublish) {
    this.producer = producer;
    this.keyedPublish = keyedPublish;
  }

  @Override
  public void validate(List<EventEnvelope<Feature>> inputs) {
    var validFeatures = new ArrayList<BrokerMessage<Feature>>();
    for (EventEnvelope<Feature> input : inputs) {
      var feature = input.event();
      OpenCopProperties properties = OpenCopPropertiesParser.readFromFeature(feature);
      // Skipping the envelope drops its metadata too, so a rejected feature contributes no
      // provenance and nothing derived from provenance downstream.
      if (isAccepted(feature, properties)) {
        if (properties != null) {
          FeatureStartAtSupport.ensureStartAt(properties);
          feature.setProperty(OpenCopPropertiesParser.OPENCOP_NODE, properties);
        }
        validFeatures.add(
            BrokerMessage.withKey(partitionKey(properties), feature, input.metadata()));
      }
    }
    if (!validFeatures.isEmpty()) {
      producer.sendAll(validFeatures);
    }
  }

  /**
   * Whether the feature goes on, logging why not. One whose objectId cannot be stored is turned
   * away before the live map, watchboxes and history see it: its save would fail the whole batch it
   * is saved with. So is a Point with no coordinates, which every later stage reads.
   */
  private boolean isAccepted(Feature feature, OpenCopProperties properties) {
    if (feature.getGeometry() instanceof Point point && point.getCoordinates() == null) {
      log.warn(
          "Skipping featureId={} of source={}: its Point has no coordinates",
          featureId(feature),
          properties == null ? null : properties.getSource());
      return false;
    }
    if (hasUnknownPosition(feature, properties)) {
      if (log.isDebugEnabled()) {
        log.debug(
            "Skipping featureId={} with unknown position (ce >= {})",
            featureId(feature),
            UNKNOWN_CE);
      }
      return false;
    }
    if (properties == null) {
      return true;
    }
    var unstorable = StorableObjectIdPolicy.violation(properties.getObjectId());
    if (unstorable.isPresent()) {
      if (log.isWarnEnabled()) {
        log.warn(
            "Skipping featureId={} of source={}: its objectId of {} characters, starting '{}', {}",
            featureId(feature),
            properties.getSource(),
            properties.getObjectId().length(),
            loggedStart(properties.getObjectId()),
            unstorable.get());
      }
      return false;
    }
    return true;
  }

  private static String featureId(Feature feature) {
    return feature.getId() == null || feature.getId().isBlank() ? "(unknown)" : feature.getId();
  }

  /**
   * Enough of an objectId to tell its sender by, without the rest of a value of any length or a
   * control character that could forge a log line.
   */
  private static String loggedStart(String objectId) {
    return CONTROL_CHARACTER
        .matcher(objectId.substring(0, Math.min(objectId.length(), LOGGED_OBJECT_ID_LENGTH)))
        .replaceAll("?");
  }

  /** No key leaves placement to the broker, which spreads the record across partitions. */
  private String partitionKey(OpenCopProperties properties) {
    if (!keyedPublish) {
      return null;
    }
    return EventPartitionKeyPolicy.keyFor(properties);
  }

  // ce=UNKNOWN alone is not sufficient: user-placed markers (e.g. a-h-G) have real
  // coordinates but ce=9999999 because ATAK doesn't compute precision for them.
  // The null island signature is ce=UNKNOWN combined with 0,0 coordinates.
  private boolean hasUnknownPosition(Feature feature, OpenCopProperties properties) {
    if (!(feature.getGeometry() instanceof Point point)
        || point.getCoordinates().getLatitude() != 0.0d
        || point.getCoordinates().getLongitude() != 0.0d) {
      return false;
    }
    if (properties == null || properties.getAttributes() == null) {
      return false;
    }
    String ceStr = properties.getAttributes().get("ce");
    if (ceStr == null) {
      return false;
    }
    try {
      return Double.parseDouble(ceStr) >= UNKNOWN_CE;
    } catch (NumberFormatException _) {
      return false;
    }
  }
}
