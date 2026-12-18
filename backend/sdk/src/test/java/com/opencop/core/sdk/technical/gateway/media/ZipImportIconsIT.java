// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.media;

import static com.opencop.core.sdk.technical.gateway.media.ZipFixtures.entryNames;
import static com.opencop.core.sdk.technical.gateway.media.ZipFixtures.png;
import static com.opencop.core.sdk.technical.gateway.media.ZipFixtures.zip;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import com.opencop.core.sdk.helper.zip.KmzUtil;
import com.opencop.core.sdk.model.media.BundledIcon;
import com.opencop.core.sdk.model.media.IconOwner;
import com.opencop.core.sdk.ports.gateway.media.MediaStore;
import com.opencop.core.sdk.technical.gateway.db.FlywayGeoFeaturesPlaceholders;
import com.opencop.core.sdk.testing.integration.NativeIntegrationFixture;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The icons an imported archive bundles, read, kept and their owners read back, against the host's
 * schema.
 */
@Timeout(60)
class ZipImportIconsIT {

  private static final UUID SOURCE_ID = UUID.fromString("00000000-0000-4000-8000-000000000d01");
  private static final UUID LAYER_ID = UUID.fromString("00000000-0000-4000-8000-000000000d11");
  private static final UUID MAPPER_ID = UUID.fromString("00000000-0000-4000-8000-000000000d21");
  private static final UUID INTEGRATION_ID =
      NativeIntegrationFixture.CONNECTION_SCHEMA.integrationId();
  private static final String ICON_PATH = "icons/marker.png";

  private static EmbeddedPostgres postgres;
  private static DataSource dataSource;

  private final JdbcTemplate jdbc = new JdbcTemplate(dataSource);
  private final MediaStore mediaStore = mock(MediaStore.class);
  private final ZipImportIcons icons =
      new ZipImportIcons(
          new JdbcKeptMediaFiles(jdbc),
          jdbc,
          new TransactionTemplate(new DataSourceTransactionManager(dataSource)),
          mediaStore);
  private final JdbcIconOwners owners = new JdbcIconOwners(jdbc);

  @BeforeAll
  static void startDatabase() throws IOException {
    postgres = EmbeddedPostgres.builder().start();
    dataSource = postgres.getPostgresDatabase();
    Flyway.configure()
        .dataSource(dataSource)
        .locations("classpath:db/migration")
        .placeholders(FlywayGeoFeaturesPlaceholders.defaultPlaceholders())
        .load()
        .migrate();
  }

  @AfterAll
  static void stopDatabase() throws IOException {
    postgres.close();
  }

  @BeforeEach
  void aSourceAndNoIcons() {
    jdbc.execute("DELETE FROM source_media");
    jdbc.execute("DELETE FROM layer_media");
    jdbc.execute("DELETE FROM media_attachment WHERE usage IN ('IMPORT_ICON', 'EVENT_DETAIL')");
    NativeIntegrationFixture.seed(jdbc);
    jdbc.update(
        """
        INSERT INTO profiles.mapper (id, qualifier, integration_id)
        VALUES (?, 'INGRESS'::profiles.mapper_qualifier, ?) ON CONFLICT DO NOTHING
        """,
        MAPPER_ID,
        INTEGRATION_ID);
    jdbc.update(
        """
        INSERT INTO profiles.data_mapper
          (id, version, name, description, editable, mapper, archived)
        VALUES (?, 1, 'Import icons fixture', 'Fixture', false, CAST('null' AS jsonb), false)
        ON CONFLICT DO NOTHING
        """,
        MAPPER_ID);
    jdbc.update(
        """
        INSERT INTO profiles.data_source
          (id, name, ingress_mapper_id, connection_spec, integration_id,
           connection_schema_version)
        VALUES (?, ?, ?, CAST('{}' AS jsonb), ?, ?)
        ON CONFLICT DO NOTHING
        """,
        SOURCE_ID,
        "Import icons fixture",
        MAPPER_ID,
        INTEGRATION_ID,
        NativeIntegrationFixture.CONNECTION_SCHEMA.schemaVersion());
  }

  /** Reading only reads: the archive's mapper gets it without its images, and nothing is kept. */
  @Test
  void readsEachImageAsAnIconAndKeepsNothing() throws IOException {
    var bundled = icons.read(kmz(png(4, 3)));

    assertThat(bundled.icons()).singleElement().satisfies(this::isTheImageAtItsPath);
    assertThat(entryNames(bundled.file())).containsExactly("doc.kml");
    assertThat(jdbc.queryForObject("SELECT count(*) FROM media_file", Integer.class)).isZero();
    verifyNoInteractions(mediaStore);
  }

  /** A mapped feature's href may be relative to one of them, as a KML names its images. */
  @Test
  void theArchivesOtherEntriesAreItsDocuments() throws IOException {
    var entries = new LinkedHashMap<String, byte[]>();
    entries.put("doc/doc.kml", "<kml/>".getBytes(StandardCharsets.UTF_8));
    entries.put(ICON_PATH, png(4, 3));

    var bundled = icons.read(zip(entries));

    assertThat(bundled.documents()).containsExactly("doc/doc.kml");
    assertThat(bundled.icons()).extracting(BundledIcon::path).containsExactly(ICON_PATH);
  }

  @Test
  void keepsEachIconAsAScopedImportIconOfItsOwner() throws IOException {
    var mediaId = keepAll(kmz(png(4, 3)), new IconOwner.Source(SOURCE_ID)).getFirst().mediaId();

    assertThat(
            jdbc.queryForMap(
                """
                SELECT a.usage::text AS usage, a.access::text AS access, a.creator_id,
                       f.mime_type, f.attributes ->> 'widthPx' AS width,
                       f.attributes ->> 'heightPx' AS height
                FROM media_attachment a JOIN media_file f ON f.id = a.id WHERE a.id = ?
                """,
                mediaId))
        .containsEntry("usage", "IMPORT_ICON")
        .containsEntry("access", "SCOPED")
        .containsEntry("creator_id", null)
        .containsEntry("mime_type", "image/png")
        .containsEntry("width", "4")
        .containsEntry("height", "3");
    assertThat(owners("source_media", "source_id", mediaId)).isEqualTo(1);
    verify(mediaStore)
        .upload(anyString(), any(InputStream.class), anyLong(), eq("image/png"), eq(mediaId));
  }

  /** Only the icons its mapping named are kept: any other image of the archive is left. */
  @Test
  void keepsOnlyTheIconsItIsGiven() throws IOException {
    var entries = new LinkedHashMap<String, byte[]>();
    entries.put("doc.kml", "<kml/>".getBytes(StandardCharsets.UTF_8));
    entries.put(ICON_PATH, png(4, 3));
    entries.put("icons/unused.png", png(2, 2));
    var bundled = icons.read(zip(entries)).icons();
    var named = bundled.stream().filter(icon -> icon.path().equals(ICON_PATH)).toList();
    var unused = bundled.stream().filter(icon -> !icon.path().equals(ICON_PATH)).toList();

    icons.keep(named, new IconOwner.Source(SOURCE_ID));

    assertThat(kept(named.getFirst().mediaId())).isEqualTo(1);
    assertThat(kept(unused.getFirst().mediaId())).isZero();
    verify(mediaStore, times(1))
        .upload(anyString(), any(InputStream.class), anyLong(), anyString(), any());
  }

  /** Some kept already: only the others are stored, and every one is linked to its owner. */
  @Test
  void keepsTheIconsNotKeptAlreadyAndLinksThemAll() throws IOException {
    var owner = new IconOwner.Source(SOURCE_ID);
    var bundled = icons.read(zip(threeImages())).icons();
    icons.keep(bundled.subList(0, 1), owner);

    var keptNew = icons.keep(bundled, owner);

    assertThat(keptNew).isEqualTo(2);
    assertThat(bundled)
        .allSatisfy(
            icon -> {
              assertThat(kept(icon.mediaId())).isEqualTo(1);
              assertThat(owners("source_media", "source_id", icon.mediaId())).isEqualTo(1);
            });
    verify(mediaStore, times(3))
        .upload(anyString(), any(InputStream.class), anyLong(), anyString(), any());
  }

  /** A store failing part-way stores no row, so the batch tried again keeps every icon. */
  @Test
  void aKeepTheStoreFailedPartWayKeepsEveryIconWhenTriedAgain() throws IOException {
    var owner = new IconOwner.Source(SOURCE_ID);
    var bundled = icons.read(zip(threeImages())).icons();
    doNothing()
        .doThrow(new IllegalStateException("The media store is away"))
        .doNothing()
        .when(mediaStore)
        .upload(anyString(), any(InputStream.class), anyLong(), anyString(), any());

    assertThatThrownBy(() -> icons.keep(bundled, owner)).isInstanceOf(UncheckedIOException.class);
    assertThat(bundled).allSatisfy(icon -> assertThat(kept(icon.mediaId())).isZero());
    clearInvocations(mediaStore);

    assertThat(icons.keep(bundled, owner)).isEqualTo(3);
    assertThat(bundled)
        .allSatisfy(
            icon -> {
              assertThat(kept(icon.mediaId())).isEqualTo(1);
              assertThat(owners("source_media", "source_id", icon.mediaId())).isEqualTo(1);
            });
    verify(mediaStore, times(3))
        .upload(anyString(), any(InputStream.class), anyLong(), anyString(), any());
  }

  /** An image whose size cannot be read is kept all the same, with no size recorded. */
  @Test
  void anImageOfUnknownSizeIsKeptWithoutOne() throws IOException {
    var entries = new LinkedHashMap<String, byte[]>();
    entries.put("doc.kml", "<kml/>".getBytes(StandardCharsets.UTF_8));
    entries.put("icons/unreadable.png", new byte[] {1, 2, 3});
    var owner = new IconOwner.Source(SOURCE_ID);
    var bundled = icons.read(zip(entries)).icons();

    icons.keep(bundled, owner);

    var mediaId = bundled.getFirst().mediaId();
    assertThat(bundled.getFirst().widthPx()).isNull();
    assertThat(
            jdbc.queryForObject(
                "SELECT attributes IS NULL FROM media_file WHERE id = ?", Boolean.class, mediaId))
        .isTrue();
  }

  /** Importing the same file again, or trying a batch again, keeps nothing more. */
  @Test
  void theSameImageIsKeptOnce() throws IOException {
    var file = kmz(png(4, 3));

    var first = keepAll(file, new IconOwner.Source(SOURCE_ID));
    var again = keepAll(file, new IconOwner.Source(SOURCE_ID));

    var mediaId = first.getFirst().mediaId();
    assertThat(again.getFirst().mediaId()).isEqualTo(mediaId);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM media_file WHERE id = ?", Integer.class, mediaId))
        .isEqualTo(1);
    assertThat(owners("source_media", "source_id", mediaId)).isEqualTo(1);
    verify(mediaStore, times(1))
        .upload(anyString(), any(InputStream.class), anyLong(), anyString(), eq(mediaId));
  }

  /**
   * An icon is one per image, whoever imported it: the same image imported into a layer is the
   * source's icon too, kept once and linked to both.
   */
  @Test
  void anotherOwnerOfTheSameImageLinksTheIconKeptAlready() throws IOException {
    var file = kmz(png(4, 3));

    var onSource = keepAll(file, new IconOwner.Source(SOURCE_ID));
    var onLayer = keepAll(file, new IconOwner.Layer(LAYER_ID));

    var mediaId = onSource.getFirst().mediaId();
    assertThat(onLayer.getFirst().mediaId()).isEqualTo(mediaId);
    assertThat(kept(mediaId)).isEqualTo(1);
    assertThat(owners("layer_media", "layer_id", mediaId)).isEqualTo(1);
    assertThat(owners("source_media", "source_id", mediaId)).isEqualTo(1);
    verify(mediaStore, times(1))
        .upload(anyString(), any(InputStream.class), anyLong(), anyString(), eq(mediaId));
  }

  /** Whoever can read one of them can read the icon. */
  @Test
  void anIconsOwnersAreTheLayersAndSourcesLinkedToIt() throws IOException {
    var mediaId = keepAll(kmz(png(4, 3)), new IconOwner.Source(SOURCE_ID)).getFirst().mediaId();
    jdbc.update("INSERT INTO layer_media (layer_id, media_id) VALUES (?, ?)", LAYER_ID, mediaId);

    assertThat(owners.of(mediaId))
        .containsExactlyInAnyOrder(new IconOwner.Source(SOURCE_ID), new IconOwner.Layer(LAYER_ID));
  }

  /** So no other media is ever served as an icon, though linked as one. */
  @Test
  void mediaKeptForAnythingElseHasNoIconOwners() {
    var mediaId = UUID.fromString("00000000-0000-4000-8000-000000000d31");
    jdbc.update(
        """
        INSERT INTO media_attachment (id, access, usage)
        VALUES (?, CAST('SCOPED' AS media_access), CAST('EVENT_DETAIL' AS media_usage))
        """,
        mediaId);
    jdbc.update(
        """
        INSERT INTO media_file (id, blob_key, original_filename, content_type, size_bytes)
        VALUES (?, 'media/photo.jpg', 'photo.jpg', CAST('IMAGE' AS media_content_type), 1)
        """,
        mediaId);
    jdbc.update("INSERT INTO source_media (source_id, media_id) VALUES (?, ?)", SOURCE_ID, mediaId);

    assertThat(owners.of(mediaId)).isEmpty();
  }

  /**
   * An icon's owners are looked up by the icon alone, on every request for it, and a media file
   * deleted removes its links by it too: each link table's key leads with the owner, so each needs
   * an index that leads with the media.
   */
  @Test
  void anIconsOwnersAreFoundThroughAnIndexOnEachLinkTable() {
    var indexed =
        jdbc.queryForList(
            """
            SELECT link.relname
            FROM pg_index idx
            JOIN pg_class link ON link.oid = idx.indrelid
            JOIN pg_attribute first_column
              ON first_column.attrelid = idx.indrelid AND first_column.attnum = idx.indkey[0]
            WHERE link.relname IN ('layer_media', 'source_media')
              AND first_column.attname = 'media_id'
            """,
            String.class);

    assertThat(indexed).containsExactlyInAnyOrder("layer_media", "source_media");
  }

  @Test
  void aFileThatIsNoArchiveBundlesNoIcons() throws IOException {
    var kml = "<kml/>".getBytes(StandardCharsets.UTF_8);

    var bundled = icons.read(kml);

    assertThat(bundled.icons()).isEmpty();
    assertThat(bundled.file()).isEqualTo(kml);
    verifyNoInteractions(mediaStore);
  }

  /** As a KMZ is read wherever it is mapped: one past the limits keeps nothing. */
  @Test
  void aKmzHoldingMoreEntriesThanAKmzMayIsRefused() throws IOException {
    var entries = new LinkedHashMap<String, byte[]>();
    for (int index = 0; index <= KmzUtil.MAX_ENTRIES; index++) {
      entries.put("icons/" + index + ".png", new byte[] {1});
    }

    assertThatThrownBy(() -> icons.read(zip(entries))).isInstanceOf(IOException.class);
    verifyNoInteractions(mediaStore);
  }

  private void isTheImageAtItsPath(BundledIcon icon) {
    assertThat(icon.path()).isEqualTo(ICON_PATH);
    assertThat(icon.widthPx()).isEqualTo(4);
    assertThat(icon.heightPx()).isEqualTo(3);
  }

  /** Reads the file's icons as the owner's and keeps every one of them. */
  private List<BundledIcon> keepAll(byte[] file, IconOwner owner) throws IOException {
    var bundled = icons.read(file).icons();
    icons.keep(bundled, owner);
    return bundled;
  }

  /** A KML and three images of different sizes, so three icons. */
  private static Map<String, byte[]> threeImages() throws IOException {
    var entries = new LinkedHashMap<String, byte[]>();
    entries.put("doc.kml", "<kml/>".getBytes(StandardCharsets.UTF_8));
    entries.put("icons/a.png", png(1, 1));
    entries.put("icons/b.png", png(2, 2));
    entries.put("icons/c.png", png(3, 3));
    return entries;
  }

  private int kept(UUID mediaId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM media_file WHERE id = ?", Integer.class, mediaId);
  }

  private int owners(String table, String ownerColumn, UUID mediaId) {
    return jdbc.queryForObject(
        "SELECT count(" + ownerColumn + ") FROM " + table + " WHERE media_id = ?",
        Integer.class,
        mediaId);
  }

  /** A KMZ whose KML names its one image, at {@link #ICON_PATH}. */
  private static byte[] kmz(byte[] icon) throws IOException {
    var entries = new LinkedHashMap<String, byte[]>();
    entries.put(
        "doc.kml",
        ("<kml><Document><Style><IconStyle><Icon><href>"
                + ICON_PATH
                + "</href></Icon></IconStyle></Style></Document></kml>")
            .getBytes(StandardCharsets.UTF_8));
    entries.put(ICON_PATH, icon);
    return zip(entries);
  }
}
