// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.integration.builtin.technical.mapping.ingress;

import com.opencop.core.sdk.business.policy.mapping.MappedObjectIdPolicy;
import com.opencop.core.sdk.model.mapper.BundledMappers;
import com.opencop.core.sdk.ports.gateway.mapping.ingress.PayloadIngressMapper;
import com.opencop.core.sdk.technical.mapper.MappingProperties;
import com.opencop.core.sdk.technical.mapper.engine.FeatureBuilder;
import com.opencop.core.sdk.technical.model.opencop.OpenCopProperties;
import com.opencop.core.sdk.technical.model.opencop.Timestampz;
import com.opencop.core.sdk.technical.model.opencop.elements.Element;
import com.opencop.core.sdk.technical.model.opencop.elements.ElementTypes;
import com.opencop.core.sdk.technical.model.opencop.elements.LineElement;
import com.opencop.core.sdk.technical.model.opencop.elements.PointElement;
import com.opencop.core.sdk.technical.model.opencop.elements.ShapeElement;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.geojson.Feature;
import org.geojson.GeoJsonObject;
import org.geojson.Geometry;
import org.geojson.GeometryCollection;
import org.geojson.LineString;
import org.geojson.LngLatAlt;
import org.geojson.MultiLineString;
import org.geojson.MultiPoint;
import org.geojson.MultiPolygon;
import org.geojson.Point;
import org.geojson.Polygon;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.MissingNode;

/**
 * Reads a GeoJSON FeatureCollection file, as a user made it, onto the source or layer it is
 * imported into. Each feature is named from its {@code name} property, or else from the first
 * property whose key holds "name"; keeps every property as an attribute; and is styled from the
 * simplestyle keys it has. A colour it gives without an opacity takes simplestyle's; a feature
 * styled by none of them, or by values that cannot be read, takes OpenCOP's default style.
 *
 * <p>The file never chooses where its features go or which objects they are: each is an object of
 * the import's source or layer, whatever id or OpenCOP source the file gives it, so it can neither
 * write onto another source nor overwrite a live object. Each is named after the record the file
 * travelled as and its place among the features mapped, so the same record mapped again maps the
 * same objects.
 */
public class GeoJsonFileIngressMapperV1 implements PayloadIngressMapper<Feature> {

  public static final String MAPPER_NAME = "GEOJSON-FILE";
  public static final String DESCRIPTION =
      "Reads a GeoJSON FeatureCollection file, naming and styling each feature from its"
          + " properties.";

  private static final String NOT_A_GEOMETRY = "Not a GeoJSON geometry";

  private static final String TYPE = "type";
  private static final String FEATURE_COLLECTION = "FeatureCollection";
  private static final String FEATURES = "features";
  private static final String GEOMETRY = "geometry";
  private static final String PROPERTIES = "properties";
  private static final String NAME = "name";

  private static final String STROKE = "stroke";
  private static final String STROKE_WIDTH = "stroke-width";
  private static final String STROKE_OPACITY = "stroke-opacity";
  private static final String FILL = "fill";
  private static final String FILL_OPACITY = "fill-opacity";
  private static final String MARKER_COLOR = "marker-color";

  /** A simplestyle colour: three or six hex digits, the {@code #} optional. */
  private static final Pattern HEX_COLOUR = Pattern.compile("#?(\\p{XDigit}{3}|\\p{XDigit}{6})");

  private static final String HEX_PREFIX = "#";
  private static final int RGB_DIGITS = 6;

  /** OpenCOP's default style, as a mapped KML feature without one takes it. */
  private static final String DEFAULT_RGB = "808080";

  private static final String DEFAULT_STROKE_ALPHA = "b3";
  private static final String DEFAULT_FILL_ALPHA = "33";
  private static final String DEFAULT_MARKER_ALPHA = "b3";

  /**
   * Simplestyle's opacity for a colour given without one: a stroke and a marker opaque, a fill 0.6.
   */
  private static final String SIMPLESTYLE_STROKE_ALPHA = "ff";

  private static final String SIMPLESTYLE_FILL_ALPHA = "99";
  private static final String SIMPLESTYLE_MARKER_ALPHA = "ff";
  private static final double DEFAULT_STROKE_WIDTH = 2d;
  private static final String STROKE_STYLE = "solid";

  /** How long a feature stays current, as a mapped KML feature does. */
  private static final Duration CURRENT_FOR =
      Duration.ofDays(FeatureBuilder.DEFAULT_STALE_DAYS_OFFSET);

  private static final double MAX_ALPHA = 255d;

  /** WGS 84, the only coordinates GeoJSON holds: a position past it is in another system. */
  private static final double MAX_LONGITUDE = 180d;

  private static final double MAX_LATITUDE = 90d;

  private static final Logger log = LoggerFactory.getLogger(GeoJsonFileIngressMapperV1.class);

  private final ObjectMapper json = new ObjectMapper();
  private final Clock clock;

  public GeoJsonFileIngressMapperV1(Clock clock) {
    this.clock = Objects.requireNonNull(clock, "clock");
  }

  @Override
  public UUID id() {
    return BundledMappers.GEOJSON_FILE;
  }

  @Override
  public String name() {
    return MAPPER_NAME;
  }

  @Override
  public String description() {
    return DESCRIPTION;
  }

  @Override
  public int version() {
    return 1;
  }

  /**
   * The file's features, each an object of the context's source named after the record and its
   * place among the features mapped. A feature with no geometry, or a geometry missing its
   * positions, has nowhere to be shown and is left out, and so is one with a position outside WGS
   * 84, as a file in metres has: shown, it would be somewhere it is not. What is left out is
   * logged.
   *
   * @param recordId the record the file travelled as
   * @throws IllegalArgumentException when the file is no GeoJSON FeatureCollection, or one of its
   *     geometries is no GeoJSON geometry
   */
  @Override
  public List<Feature> map(UUID recordId, MappingProperties context, byte[] input) {
    var now = clock.millis();
    var mapped = new ArrayList<Feature>();
    var read = 0;
    var unplaced = 0;
    var outsideWgs84 = 0;
    for (var feature : featuresOf(input)) {
      read++;
      var geometry = geometryOf(feature.path(GEOMETRY));
      var kind = geometry.flatMap(GeoJsonFileIngressMapperV1::kindOf);
      if (kind.isEmpty() || !hasPositions(geometry.get())) {
        unplaced++;
      } else if (!withinWgs84(geometry.get())) {
        outsideWgs84++;
      } else {
        var mappedObject = MappedObjectIdPolicy.objectIdOf(recordId, mapped.size());
        mapped.add(
            mapFeature(
                geometry.get(), kind.get(), feature.path(PROPERTIES), mappedObject, context, now));
      }
    }
    if (unplaced + outsideWgs84 > 0) {
      log.warn(
          "Left out {} of the {} features of a GeoJSON file of import {} for source {}: {} with no"
              + " geometry or positions, {} with a position outside WGS 84 (longitude past 180,"
              + " latitude past 90)",
          unplaced + outsideWgs84,
          read,
          context.importId(),
          context.sourceId(),
          unplaced,
          outsideWgs84);
    }
    return mapped;
  }

  private Iterable<JsonNode> featuresOf(byte[] input) {
    JsonNode file;
    try {
      file = json.readTree(input);
    } catch (JacksonException unreadable) {
      throw new IllegalArgumentException("Not a GeoJSON FeatureCollection", unreadable);
    }
    var features = file.path(FEATURES);
    if (!FEATURE_COLLECTION.equals(file.path(TYPE).asString(null)) || !features.isArray()) {
      throw new IllegalArgumentException("Not a GeoJSON FeatureCollection");
    }
    return features.values();
  }

  private Optional<GeoJsonObject> geometryOf(JsonNode geometry) {
    if (geometry.isMissingNode() || geometry.isNull()) {
      return Optional.empty();
    }
    try {
      return Optional.of(json.treeToValue(geometry, GeoJsonObject.class));
    } catch (JacksonException unreadable) {
      throw new IllegalArgumentException(NOT_A_GEOMETRY, unreadable);
    }
  }

  private static Feature mapFeature(
      GeoJsonObject geometry,
      Kind kind,
      JsonNode properties,
      String objectId,
      MappingProperties context,
      long now) {
    var mapped =
        new OpenCopProperties.Builder()
            .id(UUID.randomUUID())
            .objectId(objectId)
            .source(context.sourceId())
            .importId(context.importId())
            .displayName(nameOf(properties))
            .timestampz(new Timestampz(now, now, now + CURRENT_FOR.toMillis()))
            .attributes(attributesOf(properties))
            .element(elementOf(kind, properties))
            .build();
    return OpenCopPropertiesParser.writeToFeature(mapped, geometry);
  }

  /**
   * How a geometry is drawn; a geometry collection as its first geometry, an empty one not.
   *
   * @throws IllegalArgumentException when it is GeoJSON but no geometry, as a feature is
   */
  private static Optional<Kind> kindOf(GeoJsonObject geometry) {
    return switch (geometry) {
      case GeometryCollection collection ->
          collection.getGeometries() == null || collection.getGeometries().isEmpty()
              ? Optional.empty()
              : kindOf(collection.getGeometries().getFirst());
      case Polygon _, MultiPolygon _ -> Optional.of(Kind.AREA);
      case LineString _, MultiLineString _ -> Optional.of(Kind.LINE);
      case Point _, MultiPoint _ -> Optional.of(Kind.POINT);
      default -> throw new IllegalArgumentException(NOT_A_GEOMETRY);
    };
  }

  /**
   * Whether the geometry holds a position, and every position and list of them it names is there.
   * One missing its coordinates, or holding an empty list or a null among them, would fail every
   * feature mapped beside it where a later stage reads its positions.
   */
  private static boolean hasPositions(GeoJsonObject geometry) {
    return switch (geometry) {
      case Point point -> point.getCoordinates() != null;
      case Geometry<?> shape -> allPresent(shape.getCoordinates());
      case GeometryCollection collection -> allGeometriesHavePositions(collection);
      default -> false;
    };
  }

  /** Whether every position of a geometry {@link #hasPositions holding them all} is in WGS 84. */
  private static boolean withinWgs84(GeoJsonObject geometry) {
    return switch (geometry) {
      case Point point -> withinWgs84(point.getCoordinates());
      case Geometry<?> shape -> allWithinWgs84(shape.getCoordinates());
      case GeometryCollection collection ->
          collection.getGeometries().stream().allMatch(GeoJsonFileIngressMapperV1::withinWgs84);
      default -> false;
    };
  }

  private static boolean allWithinWgs84(List<?> positions) {
    return positions.stream()
        .allMatch(
            position ->
                position instanceof List<?> nested
                    ? allWithinWgs84(nested)
                    : position instanceof LngLatAlt lngLat && withinWgs84(lngLat));
  }

  /** A position that is no number, as NaN, is in no system. */
  private static boolean withinWgs84(LngLatAlt position) {
    return Math.abs(position.getLongitude()) <= MAX_LONGITUDE
        && Math.abs(position.getLatitude()) <= MAX_LATITUDE;
  }

  private static boolean allGeometriesHavePositions(GeometryCollection collection) {
    var geometries = collection.getGeometries();
    return geometries != null
        && !geometries.isEmpty()
        && geometries.stream().allMatch(geometry -> geometry != null && hasPositions(geometry));
  }

  private static boolean allPresent(List<?> positions) {
    return positions != null
        && !positions.isEmpty()
        && positions.stream()
            .allMatch(
                position ->
                    position instanceof List<?> nested ? allPresent(nested) : position != null);
  }

  private enum Kind {
    POINT,
    LINE,
    AREA
  }

  /** Its {@code name}, or else the first property whose key holds "name", that is some text. */
  private static String nameOf(JsonNode properties) {
    var name = textOf(properties.path(NAME));
    if (name != null) {
      return name;
    }
    for (var property : properties.properties()) {
      if (property.getKey().toLowerCase(Locale.ROOT).contains(NAME)) {
        var text = textOf(property.getValue());
        if (text != null) {
          return text;
        }
      }
    }
    return null;
  }

  private static String textOf(JsonNode value) {
    if (!value.isString() || value.stringValue().isBlank()) {
      return null;
    }
    return value.stringValue().strip();
  }

  /** Every property as text; a nested one as its JSON, as nothing else could keep it. */
  private static Map<String, String> attributesOf(JsonNode properties) {
    var attributes = new LinkedHashMap<String, String>();
    for (var property : properties.properties()) {
      if (!property.getKey().isBlank()) {
        attributes.put(property.getKey(), attributeOf(property.getValue()));
      }
    }
    return attributes;
  }

  private static String attributeOf(JsonNode value) {
    if (value.isNull()) {
      return null;
    }
    return value.isContainer() ? value.toString() : value.asString();
  }

  private static Element elementOf(Kind kind, JsonNode properties) {
    return switch (kind) {
      case POINT ->
          new PointElement.Builder()
              .fillColor(
                  colour(
                      properties.path(MARKER_COLOR),
                      MissingNode.getInstance(),
                      SIMPLESTYLE_MARKER_ALPHA,
                      DEFAULT_MARKER_ALPHA))
              .type(ElementTypes.POINT)
              .build();
      case LINE ->
          new LineElement.Builder()
              .strokeStyle(STROKE_STYLE)
              .strokeWeight(strokeWidthOf(properties))
              .strokeColor(strokeColourOf(properties))
              .type(ElementTypes.LINE)
              .build();
      case AREA ->
          new ShapeElement.Builder()
              .fillColor(
                  colour(
                      properties.path(FILL),
                      properties.path(FILL_OPACITY),
                      SIMPLESTYLE_FILL_ALPHA,
                      DEFAULT_FILL_ALPHA))
              .strokeStyle(STROKE_STYLE)
              .strokeWeight(strokeWidthOf(properties))
              .strokeColor(strokeColourOf(properties))
              .type(ElementTypes.POLYGON)
              .build();
    };
  }

  private static String strokeColourOf(JsonNode properties) {
    return colour(
        properties.path(STROKE),
        properties.path(STROKE_OPACITY),
        SIMPLESTYLE_STROKE_ALPHA,
        DEFAULT_STROKE_ALPHA);
  }

  private static double strokeWidthOf(JsonNode properties) {
    var width = properties.path(STROKE_WIDTH);
    return width.isNumber() && width.doubleValue() >= 0
        ? width.doubleValue()
        : DEFAULT_STROKE_WIDTH;
  }

  /**
   * OpenCOP's {@code #rrggbbaa}, from a simplestyle colour and opacity: a colour given without an
   * opacity takes simplestyle's, and neither given is OpenCOP's default.
   */
  private static String colour(
      JsonNode colour, JsonNode opacity, String simplestyleAlpha, String defaultAlpha) {
    var rgb = rgbOf(colour);
    var alpha = alphaOf(opacity).orElse(rgb.isPresent() ? simplestyleAlpha : defaultAlpha);
    return HEX_PREFIX + rgb.orElse(DEFAULT_RGB) + alpha;
  }

  private static Optional<String> rgbOf(JsonNode colour) {
    if (!colour.isString() || !HEX_COLOUR.matcher(colour.stringValue()).matches()) {
      return Optional.empty();
    }
    var hex = colour.stringValue().replace(HEX_PREFIX, "");
    if (hex.length() == RGB_DIGITS) {
      return Optional.of(hex);
    }
    var expanded = new StringBuilder();
    hex.chars().forEach(digit -> expanded.append((char) digit).append((char) digit));
    return Optional.of(expanded.toString());
  }

  /** A simplestyle opacity, from 0 to 1, as the two hex digits of an alpha. */
  private static Optional<String> alphaOf(JsonNode opacity) {
    if (!opacity.isNumber() || opacity.doubleValue() < 0 || opacity.doubleValue() > 1) {
      return Optional.empty();
    }
    return Optional.of("%02x".formatted(Math.round(opacity.doubleValue() * MAX_ALPHA)));
  }
}
