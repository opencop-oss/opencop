// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.integration.builtin.technical.mapping.ingress;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.entry;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.opencop.core.sdk.business.policy.mapping.MappedObjectIdPolicy;
import com.opencop.core.sdk.model.mapper.BundledMappers;
import com.opencop.core.sdk.technical.mapper.MappingProperties;
import com.opencop.core.sdk.technical.model.opencop.OpenCopProperties;
import com.opencop.core.sdk.technical.model.opencop.elements.Element;
import com.opencop.core.sdk.technical.model.opencop.elements.ElementTypes;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.geojson.Feature;
import org.geojson.LineString;
import org.geojson.MultiPolygon;
import org.geojson.Point;
import org.geojson.Polygon;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

class GeoJsonFileIngressMapperV1Test {

  private static final Instant NOW = Instant.parse("2026-11-11T12:00:00Z");
  private static final UUID SOURCE = UUID.fromString("5b1c2d3e-4f50-4617-8293-a4b5c6d7e8f9");
  private static final UUID IMPORT = UUID.fromString("0a1b2c3d-4e5f-4607-8192-a3b4c5d6e7f8");
  private static final MappingProperties CONTEXT = new MappingProperties(SOURCE, IMPORT, false);
  private static final String POINT = "{\"type\": \"Point\", \"coordinates\": [2.35, 48.85]}";
  private static final String LINE =
      "{\"type\": \"LineString\", \"coordinates\": [[2.35, 48.85], [2.36, 48.86]]}";
  private static final String POLYGON =
      """
      {"type": "Polygon", "coordinates": [[[2.35, 48.85], [2.36, 48.85], [2.36, 48.86], \
      [2.35, 48.85]]]}""";

  private final GeoJsonFileIngressMapperV1 mapper =
      new GeoJsonFileIngressMapperV1(Clock.fixed(NOW, ZoneOffset.UTC));

  @Test
  void isNativesGeoJsonFileMapper() {
    assertThat(mapper.id()).isEqualTo(BundledMappers.GEOJSON_FILE);
    assertThat(mapper.name()).isEqualTo("GEOJSON-FILE");
    assertThat(mapper.version()).isEqualTo(1);
  }

  @Test
  void namesAFeatureFromItsNameAndKeepsEveryPropertyAsAnAttribute() throws Exception {
    var mapped =
        only(
            collection(
                feature(
                    POINT,
                    """
                    {"name": "Checkpoint 4", "callsign": "CP4", "height": 12.5, "manned": true,
                     "note": null}""")));

    assertThat(mapped.getDisplayName()).isEqualTo("Checkpoint 4");
    assertThat(mapped.getAttributes())
        .containsExactly(
            entry("name", "Checkpoint 4"),
            entry("callsign", "CP4"),
            entry("height", "12.5"),
            entry("manned", "true"),
            entry("note", null));
  }

  /** The first property whose key holds "name", in any case, when it has no {@code name}. */
  @Test
  void anUnnamedFeatureIsNamedFromTheFirstPropertyWhoseKeyHoldsName() throws Exception {
    var mapped =
        only(
            collection(
                feature(
                    POINT,
                    """
                    {"code": "A1", "Site_NAME": "Hill 210", "name_alt": "Other"}""")));

    assertThat(mapped.getDisplayName()).isEqualTo("Hill 210");
  }

  @Test
  void aBlankNameFallsToTheNextPropertyWhoseKeyHoldsName() throws Exception {
    var mapped =
        only(
            collection(
                feature(
                    POINT,
                    """
                    {"name": "  ", "objectName": "Bridge"}""")));

    assertThat(mapped.getDisplayName()).isEqualTo("Bridge");
  }

  @Test
  void aFeatureWithNoNameHasNone() throws Exception {
    var mapped = only(collection(feature(POINT, "{\"code\": \"A1\"}")));

    assertThat(mapped.getDisplayName()).isNull();
  }

  @Test
  void aFeatureWithNoPropertiesHasNoNameAndNoAttributes() throws Exception {
    var mapped = only(collection("{\"type\": \"Feature\", \"geometry\": " + POINT + "}"));

    assertThat(mapped.getDisplayName()).isNull();
    assertThat(mapped.getAttributes()).isEmpty();
  }

  /** A nested value is kept as its JSON text, as nothing else could keep it. */
  @Test
  void aNestedPropertyIsKeptAsItsJsonText() throws Exception {
    var mapped =
        only(
            collection(
                feature(
                    POINT,
                    """
                    {"tags": ["a", "b"], "owner": {"unit": "2-7"}}""")));

    assertThat(mapped.getAttributes())
        .containsExactly(entry("tags", "[\"a\",\"b\"]"), entry("owner", "{\"unit\":\"2-7\"}"));
  }

  @Test
  void aPolygonIsStyledFromItsStrokeAndFillKeys() throws Exception {
    var element =
        only(collection(
                feature(
                    POLYGON,
                    """
                        {"stroke": "#ff0000", "stroke-width": 3, "stroke-opacity": 0.5,
                         "fill": "#00FF00", "fill-opacity": 0.25}""")))
            .getElement();

    assertThat(element.getType()).isEqualTo(ElementTypes.POLYGON.getType());
    assertThat(element.get("strokeColor")).isEqualTo("#ff000080");
    assertThat(element.get("strokeWeight")).isEqualTo(3.0);
    assertThat(element.get("strokeStyle")).isEqualTo("solid");
    assertThat(element.get("fillColor")).isEqualTo("#00FF0040");
  }

  /** A colour given without an opacity takes simplestyle's: a stroke is opaque. */
  @Test
  void aLineIsStyledFromItsStrokeKeysWithAShortColourExpanded() throws Exception {
    var element =
        only(collection(
                feature(
                    LINE,
                    """
                        {"stroke": "#00f", "stroke-width": 4}""")))
            .getElement();

    assertThat(element.getType()).isEqualTo(ElementTypes.LINE.getType());
    assertThat(element.get("strokeColor")).isEqualTo("#0000ffff");
    assertThat(element.get("strokeWeight")).isEqualTo(4.0);
  }

  @Test
  void aPointIsColouredFromItsMarkerColour() throws Exception {
    var element = only(collection(feature(POINT, "{\"marker-color\": \"123456\"}"))).getElement();

    assertThat(element.getType()).isEqualTo(ElementTypes.POINT.getType());
    assertThat(element.get("fillColor")).isEqualTo("#123456ff");
  }

  @Test
  void anUnstyledFeatureTakesTheDefaultStyle() throws Exception {
    var mapped =
        mapper.map(
            UUID.randomUUID(),
            CONTEXT,
            bytes(collection(feature(POINT, "{}"), feature(LINE, "{}"), feature(POLYGON, "{}"))));

    assertThat(elements(mapped))
        .satisfiesExactly(
            point -> assertThat(point.get("fillColor")).isEqualTo("#808080b3"),
            line -> {
              assertThat(line.get("strokeColor")).isEqualTo("#808080b3");
              assertThat(line.get("strokeWeight")).isEqualTo(2.0);
              assertThat(line.get("strokeStyle")).isEqualTo("solid");
            },
            polygon -> {
              assertThat(polygon.get("fillColor")).isEqualTo("#80808033");
              assertThat(polygon.get("strokeColor")).isEqualTo("#808080b3");
              assertThat(polygon.get("strokeWeight")).isEqualTo(2.0);
            });
  }

  /** A fill given without an opacity takes simplestyle's 0.6; an opacity alone, the grey. */
  @Test
  void aFillWithoutAnOpacityTakesSimplestylesAndAnOpacityAloneTheDefaultColour() throws Exception {
    var mapped =
        mapper.map(
            UUID.randomUUID(),
            CONTEXT,
            bytes(
                collection(
                    feature(POLYGON, "{\"fill\": \"#336699\"}"),
                    feature(POLYGON, "{\"fill-opacity\": 0.5, \"stroke-width\": 0}"))));

    assertThat(elements(mapped))
        .satisfiesExactly(
            filled -> assertThat(filled.get("fillColor")).isEqualTo("#33669999"),
            seeThrough -> {
              assertThat(seeThrough.get("fillColor")).isEqualTo("#80808080");
              assertThat(seeThrough.get("strokeWeight")).isEqualTo(0.0);
            });
  }

  /** A user's file is read as far as it can be: a style value that is not one is not used. */
  @Test
  void aStyleValueThatCannotBeReadTakesTheDefault() throws Exception {
    var element =
        only(collection(
                feature(
                    POLYGON,
                    """
                        {"stroke": "red", "stroke-width": "wide", "stroke-opacity": 3,
                         "fill": "#12345", "fill-opacity": "half"}""")))
            .getElement();

    assertThat(element.get("strokeColor")).isEqualTo("#808080b3");
    assertThat(element.get("strokeWeight")).isEqualTo(2.0);
    assertThat(element.get("fillColor")).isEqualTo("#80808033");
  }

  @Test
  void eachGeometryKindGetsItsElement() throws Exception {
    var multiPolygon =
        """
        {"type": "MultiPolygon", "coordinates": [[[[2.35, 48.85], [2.36, 48.85], [2.36, 48.86], \
        [2.35, 48.85]]]]}""";

    var mapped =
        mapper.map(
            UUID.randomUUID(),
            CONTEXT,
            bytes(
                collection(
                    feature(POINT, "{}"),
                    feature(LINE, "{}"),
                    feature(POLYGON, "{}"),
                    feature(multiPolygon, "{}"))));

    assertThat(mapped)
        .extracting(Feature::getGeometry)
        .hasExactlyElementsOfTypes(
            Point.class, LineString.class, Polygon.class, MultiPolygon.class);
    assertThat(elements(mapped))
        .extracting(Element::getType)
        .containsExactly(
            ElementTypes.POINT.getType(),
            ElementTypes.LINE.getType(),
            ElementTypes.POLYGON.getType(),
            ElementTypes.POLYGON.getType());
  }

  /** A geometry collection is drawn as its first geometry; an empty one has nothing to draw. */
  @Test
  void aGeometryCollectionIsDrawnAsItsFirstGeometry() throws Exception {
    var mixed =
        "{\"type\": \"GeometryCollection\", \"geometries\": [%s, %s]}".formatted(POLYGON, POINT);
    var empty = "{\"type\": \"GeometryCollection\", \"geometries\": []}";

    var mapped =
        mapper.map(
            UUID.randomUUID(),
            CONTEXT,
            bytes(collection(feature(mixed, "{\"fill\": \"#0000ff\"}"), feature(empty, "{}"))));

    assertThat(elements(mapped))
        .singleElement()
        .satisfies(
            element -> {
              assertThat(element.getType()).isEqualTo(ElementTypes.POLYGON.getType());
              assertThat(element.get("fillColor")).isEqualTo("#0000ff99");
            });
  }

  /**
   * The file never chooses where its features go or which objects they are: a feature's own id
   * could overwrite a live object, and its own source could write onto another. Each is named after
   * the record the file travelled as and its place, so the same record maps the same objects.
   */
  @Test
  void aFeaturesOwnIdAndSourceAreIgnored() throws Exception {
    var forged =
        """
        {"type": "Feature", "id": "live-object-7", "geometry": %s,
         "properties": {"name": "Forged", "opencop": {"source": "%s", "objectId": "live-object-7"}}}"""
            .formatted(POINT, UUID.randomUUID());
    var file = bytes(collection(forged, feature(POINT, "{}")));
    var record = UUID.randomUUID();

    var first = mapper.map(record, CONTEXT, file);
    var again = mapper.map(record, CONTEXT, file);
    var elsewhere = mapper.map(UUID.randomUUID(), CONTEXT, file);

    var mapped = properties(first.getFirst());
    assertThat(mapped.getSource()).isEqualTo(SOURCE);
    assertThat(mapped.getImportId()).isEqualTo(IMPORT);
    assertThat(first.getFirst().getId()).isNotEqualTo("live-object-7");
    assertThat(first)
        .extracting(feature -> properties(feature).getObjectId())
        .containsExactly(
            MappedObjectIdPolicy.objectIdOf(record, 0), MappedObjectIdPolicy.objectIdOf(record, 1));
    assertThat(again)
        .extracting(feature -> properties(feature).getObjectId())
        .containsExactlyElementsOf(
            first.stream().map(feature -> properties(feature).getObjectId()).toList());
    assertThat(properties(elsewhere.getFirst()).getObjectId()).isNotEqualTo(mapped.getObjectId());
    assertThat(properties(again.getFirst()).getId()).isNotEqualTo(mapped.getId());
  }

  @Test
  void aFeatureIsCurrentFromNowForAYear() throws Exception {
    var mapped = only(collection(feature(POINT, "{}")));

    assertThat(mapped.getTimestampz().getStart()).isEqualTo(NOW.toEpochMilli());
    assertThat(mapped.getTimestampz().getTime()).isEqualTo(NOW.toEpochMilli());
    assertThat(mapped.getTimestampz().getStale())
        .isEqualTo(NOW.plus(Duration.ofDays(365)).toEpochMilli());
  }

  /** A feature with no geometry has nowhere to be shown. */
  @Test
  void aFeatureWithNoGeometryIsLeftOut() throws Exception {
    var mapped =
        mapper.map(
            UUID.randomUUID(),
            CONTEXT,
            bytes(
                collection(
                    "{\"type\": \"Feature\", \"geometry\": null, \"properties\": {\"name\": \"x\"}}",
                    feature(POINT, "{\"name\": \"kept\"}"))));

    assertThat(mapped)
        .extracting(feature -> properties(feature).getDisplayName())
        .containsExactly("kept");
  }

  /**
   * A geometry missing its positions has nowhere to be shown either, and a later stage reading them
   * would fail every feature mapped beside it.
   */
  @Test
  void aGeometryMissingItsPositionsIsLeftOut() throws Exception {
    var missing =
        List.of(
            "{\"type\": \"Point\"}",
            "{\"type\": \"Point\", \"coordinates\": null}",
            "{\"type\": \"LineString\", \"coordinates\": []}",
            "{\"type\": \"LineString\", \"coordinates\": null}",
            "{\"type\": \"MultiPoint\", \"coordinates\": [[2.35, 48.85], null]}",
            "{\"type\": \"Polygon\", \"coordinates\": [[]]}",
            "{\"type\": \"GeometryCollection\", \"geometries\": [%s, {\"type\": \"Point\"}]}"
                .formatted(POINT));
    var features = new ArrayList<String>();
    missing.forEach(geometry -> features.add(feature(geometry, "{\"name\": \"left out\"}")));
    features.add(feature(POINT, "{\"name\": \"kept\"}"));

    var mapped =
        mapper.map(UUID.randomUUID(), CONTEXT, bytes(collection(features.toArray(String[]::new))));

    assertThat(mapped)
        .extracting(feature -> properties(feature).getDisplayName())
        .containsExactly("kept");
  }

  /**
   * A position outside WGS 84, as a file in metres holds, would be shown somewhere it is not: its
   * feature is left out, and the log says how many were, and why.
   */
  @Test
  void aFeatureWithAPositionOutsideWgs84IsLeftOutAndLogged() throws Exception {
    var outside =
        List.of(
            "{\"type\": \"Point\", \"coordinates\": [10, 95]}",
            "{\"type\": \"Point\", \"coordinates\": [200, 10]}",
            "{\"type\": \"LineString\", \"coordinates\": [[2.35, 48.85], [261845.7, 6250566.7]]}",
            "{\"type\": \"GeometryCollection\", \"geometries\": [%s, %s]}"
                .formatted(POINT, "{\"type\": \"Point\", \"coordinates\": [-181, 0]}"));
    var features = new ArrayList<String>();
    outside.forEach(geometry -> features.add(feature(geometry, "{\"name\": \"left out\"}")));
    features.add("{\"type\": \"Feature\", \"geometry\": null, \"properties\": {}}");
    features.add(feature(POINT, "{\"name\": \"kept\"}"));
    var logger = (Logger) LoggerFactory.getLogger(GeoJsonFileIngressMapperV1.class);
    var logs = new ListAppender<ILoggingEvent>();
    logs.start();
    logger.addAppender(logs);

    List<Feature> mapped;
    try {
      mapped =
          mapper.map(
              UUID.randomUUID(), CONTEXT, bytes(collection(features.toArray(String[]::new))));
    } finally {
      logger.detachAppender(logs);
    }

    assertThat(mapped)
        .extracting(feature -> properties(feature).getDisplayName())
        .containsExactly("kept");
    assertThat(logs.list)
        .extracting(ILoggingEvent::getFormattedMessage)
        .containsExactly(
            ("Left out 5 of the 6 features of a GeoJSON file of import %s for source %s: 1 with no"
                    + " geometry or positions, 4 with a position outside WGS 84 (longitude past"
                    + " 180, latitude past 90)")
                .formatted(IMPORT, SOURCE));
  }

  /** WGS 84's own bounds are in it: a pole, or the antimeridian, is somewhere. */
  @Test
  void aPositionOnWgs84sBoundsIsKept() throws Exception {
    var mapped =
        mapper.map(
            UUID.randomUUID(),
            CONTEXT,
            bytes(
                collection(
                    feature("{\"type\": \"Point\", \"coordinates\": [180, 90]}", "{}"),
                    feature("{\"type\": \"Point\", \"coordinates\": [-180, -90]}", "{}"))));

    assertThat(mapped).hasSize(2);
  }

  /**
   * A geometry that is not GeoJSON's, or GeoJSON that is no geometry, makes the file unreadable.
   */
  @Test
  void aFileHoldingAGeometryThatIsNoneIsRefused() {
    var circle = "{\"type\": \"Circle\", \"coordinates\": [2.35, 48.85], \"radius\": 10}";
    var nestedFeature = feature(POINT, "{}");

    for (var geometry : List.of(circle, nestedFeature)) {
      assertThatThrownBy(
              () ->
                  mapper.map(
                      UUID.randomUUID(), CONTEXT, bytes(collection(feature(geometry, "{}")))))
          .isInstanceOf(IllegalArgumentException.class);
    }
  }

  @Test
  void anEmptyCollectionMapsNothing() throws Exception {
    assertThat(mapper.map(UUID.randomUUID(), CONTEXT, bytes(collection()))).isEmpty();
  }

  @Test
  void aFileThatIsNoFeatureCollectionIsRefused() {
    assertThatThrownBy(
            () ->
                mapper.map(
                    UUID.randomUUID(), CONTEXT, bytes(feature(POINT, "{\"name\": \"alone\"}"))))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> mapper.map(UUID.randomUUID(), CONTEXT, bytes("<kml/>")))
        .isInstanceOf(IllegalArgumentException.class);
  }

  private OpenCopProperties only(String collection) throws Exception {
    var mapped = mapper.map(UUID.randomUUID(), CONTEXT, bytes(collection));
    assertThat(mapped).hasSize(1);
    return properties(mapped.getFirst());
  }

  private static List<Element> elements(List<Feature> features) {
    return features.stream().map(feature -> properties(feature).getElement()).toList();
  }

  private static OpenCopProperties properties(Feature feature) {
    return OpenCopPropertiesParser.readFromFeature(feature);
  }

  private static String collection(String... features) {
    return "{\"type\": \"FeatureCollection\", \"features\": [" + String.join(",", features) + "]}";
  }

  private static String feature(String geometry, String properties) {
    return "{\"type\": \"Feature\", \"geometry\": %s, \"properties\": %s}"
        .formatted(geometry, properties);
  }

  private static byte[] bytes(String text) {
    return text.getBytes(StandardCharsets.UTF_8);
  }
}
