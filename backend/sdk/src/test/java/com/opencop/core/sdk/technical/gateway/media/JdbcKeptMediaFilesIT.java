// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.media;

import static org.assertj.core.api.Assertions.assertThat;

import com.opencop.core.sdk.model.media.KeptMediaFile;
import com.opencop.core.sdk.model.media.MediaContentType;
import com.opencop.core.sdk.model.media.MediaUsage;
import com.opencop.core.sdk.technical.gateway.db.FlywayGeoFeaturesPlaceholders;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.IOException;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.jdbc.core.JdbcTemplate;

/** Media rows kept by content, written and found again against the host's schema. */
@Timeout(60)
class JdbcKeptMediaFilesIT {

  private static final UUID VIDEO_ID = UUID.fromString("00000000-0000-4000-8000-000000000e01");
  private static final UUID UNKEPT_ID = UUID.fromString("00000000-0000-4000-8000-000000000e02");

  private static EmbeddedPostgres postgres;
  private static DataSource dataSource;

  private final JdbcTemplate jdbc = new JdbcTemplate(dataSource);
  private final JdbcKeptMediaFiles keptFiles = new JdbcKeptMediaFiles(jdbc);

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
  void noMedia() {
    jdbc.execute("DELETE FROM media_attachment WHERE usage = 'EVENT_DETAIL'");
  }

  /** A connection's file is ready, scoped and no user's, and typed as its format is served. */
  @Test
  void keepsAFileAsReadyScopedMediaOfNoUser() {
    keptFiles.keep(List.of(video("clip.mp4")), MediaUsage.EVENT_DETAIL);

    assertThat(
            jdbc.queryForMap(
                """
                SELECT a.usage::text AS usage, a.access::text AS access, a.creator_id,
                       a.owner_id, f.content_type::text AS content_type, f.mime_type,
                       f.size_bytes, f.original_filename, f.status, f.attributes
                FROM media_attachment a JOIN media_file f ON f.id = a.id WHERE a.id = ?
                """,
                VIDEO_ID))
        .containsEntry("usage", "EVENT_DETAIL")
        .containsEntry("access", "SCOPED")
        .containsEntry("creator_id", null)
        .containsEntry("owner_id", null)
        .containsEntry("content_type", "VIDEO")
        .containsEntry("mime_type", "video/mp4")
        .containsEntry("size_bytes", 2_048L)
        .containsEntry("original_filename", "clip.mp4")
        .containsEntry("status", "READY")
        .containsEntry("attributes", null);
  }

  /** Keeping a file kept already leaves it as it was first kept. */
  @Test
  void aFileKeptAlreadyIsLeftAsItIs() {
    keptFiles.keep(List.of(video("clip.mp4")), MediaUsage.EVENT_DETAIL);

    keptFiles.keep(List.of(video("renamed.mp4")), MediaUsage.EVENT_DETAIL);

    assertThat(
            jdbc.queryForObject(
                "SELECT original_filename FROM media_file WHERE id = ?", String.class, VIDEO_ID))
        .isEqualTo("clip.mp4");
  }

  @Test
  void findsOnlyTheFilesItKeeps() {
    keptFiles.keep(List.of(video("clip.mp4")), MediaUsage.EVENT_DETAIL);

    assertThat(keptFiles.keptAmong(Set.of(VIDEO_ID, UNKEPT_ID))).containsExactly(VIDEO_ID);
  }

  private static KeptMediaFile video(String filename) {
    return new KeptMediaFile(
        VIDEO_ID,
        "media/2026/11/16/" + VIDEO_ID + "/clip.mp4",
        filename,
        MediaContentType.VIDEO,
        2_048,
        "video/mp4",
        null);
  }
}
