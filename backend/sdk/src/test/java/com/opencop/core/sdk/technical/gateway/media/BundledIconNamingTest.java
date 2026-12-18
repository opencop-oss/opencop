// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import com.opencop.core.sdk.model.mapper.MappingWarning;
import com.opencop.core.sdk.model.mapper.OnMissing;
import com.opencop.core.sdk.model.mapper.config.XmlFormatConfig;
import com.opencop.core.sdk.model.mapper.profile.DynamicMapper;
import com.opencop.core.sdk.model.mapper.rules.MappedTargetField;
import com.opencop.core.sdk.model.mapper.rules.MappingRule;
import com.opencop.core.sdk.model.mapper.rules.TargetField;
import com.opencop.core.sdk.model.mapper.selector.RecordSelector;
import com.opencop.core.sdk.model.mapper.source.XPathSource;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import com.opencop.core.sdk.technical.mapper.MappingProperties;
import com.opencop.core.sdk.technical.mapper.engine.FeatureBuilder;
import com.opencop.core.sdk.technical.mapper.engine.extractor.kml.KmlExtractor;
import com.opencop.core.sdk.technical.mapper.engine.session.SessionField;
import com.opencop.core.sdk.technical.model.opencop.elements.MediaIconElement;
import com.opencop.core.sdk.technical.model.opencop.parser.OpenCopPropertiesParser;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import net.sf.saxon.s9api.XdmNode;
import org.geojson.Feature;
import org.geojson.Point;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/**
 * A KMZ's icon from end to end, as the Processor maps an imported file: read from the archive as
 * its owner's icon, its href read from the KML's placemark, and the feature built naming the icon.
 * Reading keeps nothing: only a mapping that named the icon has it kept.
 */
class BundledIconNamingTest {

  private static final String KML_NS = "http://www.opengis.net/kml/2.2";
  private static final String GX_NS = "http://www.google.com/kml/ext/2.2";
  private static final String ICON_PATH = "icons/sample-marker.png";
  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000203");
  private static final UUID IMPORT_ID = UUID.fromString("00000000-0000-4000-8000-000000000103");

  private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
  private final MediaStore mediaStore = mock(MediaStore.class);
  private final ZipImportIcons icons =
      new ZipImportIcons(
          new JdbcKeptMediaFiles(jdbc), jdbc, mock(TransactionTemplate.class), mediaStore);

  @Test
  void aPlacemarksIconHrefNamesTheIconTheArchiveBundles() throws Exception {
    var bundled = icons.read(kmz());
    var placemark = onlyPlacemark(ZipFixtures.entry(bundled.file(), "doc.kml"));
    var iconHref = placemark.extractor().selectString(placemark.node(), rule("kmlstyle:iconHref"));

    var feature =
        buildFeature(
            placemark, iconHref, new MappingProperties(SOURCE_ID, IMPORT_ID, false, bundled));

    assertThat(iconHref).isEqualTo(ICON_PATH);
    var icon = bundled.icons().getFirst();
    assertThat(OpenCopPropertiesParser.readFromFeature(feature).getElement())
        .satisfies(
            element -> {
              assertThat(element.getType()).isEqualTo("media-icon");
              assertThat(element.get(MediaIconElement.HREF))
                  .isEqualTo("opencop:url:/v1/icons/" + icon.mediaId() + "#8x8");
            });
    verifyNoInteractions(jdbc, mediaStore);
  }

  /**
   * An href is relative to the KML naming it: a README listed before a nested KML, beside an image
   * of the same name, must not make that image win over the one beside the KML.
   */
  @Test
  void aRelativeHrefNamesTheImageBesideItsKmlWhateverEntryComesFirst() throws Exception {
    var entries = new LinkedHashMap<String, byte[]>();
    entries.put("README.txt", "About this archive".getBytes(StandardCharsets.UTF_8));
    entries.put("sub/doc.kml", kml("icon.png"));
    entries.put("icon.png", ZipFixtures.png(8, 8));
    entries.put("sub/icon.png", ZipFixtures.png(16, 8));

    var bundled = icons.read(ZipFixtures.zip(entries));
    var placemark = onlyPlacemark(ZipFixtures.entry(bundled.file(), "sub/doc.kml"));
    var iconHref = placemark.extractor().selectString(placemark.node(), rule("kmlstyle:iconHref"));
    var feature =
        buildFeature(
            placemark, iconHref, new MappingProperties(SOURCE_ID, IMPORT_ID, false, bundled));

    assertThat(bundled.documents()).containsExactly("sub/doc.kml");
    var besideTheKml =
        bundled.icons().stream()
            .filter(icon -> icon.path().equals("sub/icon.png"))
            .findFirst()
            .orElseThrow();
    assertThat(
            OpenCopPropertiesParser.readFromFeature(feature)
                .getElement()
                .get(MediaIconElement.HREF))
        .isEqualTo("opencop:url:/v1/icons/" + besideTheKml.mediaId() + "#16x8");
  }

  private record Placemark(KmlExtractor extractor, XdmNode node) {}

  private static Placemark onlyPlacemark(byte[] kml) throws Exception {
    var profile =
        new DynamicMapper(
            UUID.randomUUID(),
            true,
            new XmlFormatConfig(Map.of("kml", KML_NS, "gx", GX_NS), true),
            new RecordSelector(new XPathSource("//kml:Placemark"), OnMissing.ERROR),
            List.of());
    var extractor = KmlExtractor.fromProfile(profile);
    var records = extractor.selectRecords(kml, profile);
    assertThat(records).hasSize(1);
    return new Placemark(extractor, records.getFirst());
  }

  private static Feature buildFeature(
      Placemark placemark, String iconHref, MappingProperties properties) throws Exception {
    var geometry =
        new ObjectMapper()
            .readValue(
                placemark.extractor().selectString(placemark.node(), rule("kmlgeom:geojson")),
                Point.class);
    Map<String, SessionField> fields = new HashMap<>();
    fields.put(TargetField.GEOMETRY.path(), field(TargetField.GEOMETRY, geometry));
    fields.put(
        TargetField.ELEMENT_ICON_LOCATION.path(),
        field(TargetField.ELEMENT_ICON_LOCATION, iconHref));
    List<MappingWarning> warnings = new ArrayList<>();
    var features = new FeatureBuilder(fields, properties, warnings, 0).build();
    assertThat(features).hasSize(1);
    return features.getFirst();
  }

  private static MappingRule rule(String xpath) {
    return new MappingRule(
        UUID.randomUUID(), true, null, null, new XPathSource(xpath), null, OnMissing.NULL, null);
  }

  private static SessionField field(TargetField target, Object value) {
    return new SessionField(
        new MappingRule(
            UUID.randomUUID(),
            true,
            new MappedTargetField(target),
            null,
            null,
            List.of(),
            OnMissing.NULL,
            null),
        value);
  }

  private static byte[] kmz() throws Exception {
    var entries = new LinkedHashMap<String, byte[]>();
    entries.put("doc.kml", kml(ICON_PATH));
    entries.put(ICON_PATH, ZipFixtures.png(8, 8));
    return ZipFixtures.zip(entries);
  }

  private static byte[] kml(String iconHref) {
    return """
        <?xml version="1.0" encoding="UTF-8"?>
        <kml xmlns="http://www.opengis.net/kml/2.2">
          <Document>
            <Style id="sample-marker-style">
              <IconStyle><Icon><href>%s</href></Icon></IconStyle>
            </Style>
            <Placemark>
              <name>SAMPLE KMZ POINT</name>
              <styleUrl>#sample-marker-style</styleUrl>
              <Point><coordinates>-100.30,40.30,0</coordinates></Point>
            </Placemark>
          </Document>
        </kml>
        """
        .formatted(iconHref)
        .getBytes(StandardCharsets.UTF_8);
  }
}
