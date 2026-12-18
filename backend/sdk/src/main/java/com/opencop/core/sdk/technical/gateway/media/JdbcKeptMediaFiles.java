// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

package com.opencop.core.sdk.technical.gateway.media;

import com.opencop.core.sdk.model.media.KeptMediaFile;
import com.opencop.core.sdk.model.media.MediaAccess;
import com.opencop.core.sdk.model.media.MediaAttributes;
import com.opencop.core.sdk.model.media.MediaUsage;
import com.opencop.core.sdk.ports.gateway.media.KeptMediaFiles;
import java.sql.Array;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Collection;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.ObjectWriter;

/**
 * Keeps media rows with SQL rather than the media entities, in a few statements whatever their
 * number, so a row kept already is left as it is ({@code ON CONFLICT DO NOTHING}).
 */
public final class JdbcKeptMediaFiles implements KeptMediaFiles {

  /** The SQL types the arrays of a multi-row write hold. */
  private static final String UUID_TYPE = "uuid";

  private static final String TEXT_TYPE = "text";

  private static final String BIGINT_TYPE = "bigint";

  /** Writes each file's shared row, scoped and of no user; a row kept already is left. */
  private static final String INSERT_ATTACHMENTS =
      """
      INSERT INTO media_attachment (id, creator_id, owner_id, access, created_at, usage)
      SELECT kept.id, NULL, NULL, CAST(? AS media_access), now(),
             CAST(? AS media_usage)
      FROM unnest(?::uuid[]) AS kept(id)
      ON CONFLICT (id) DO NOTHING
      """;

  /** Writes each file's own row, as the media store holds it; a row kept already is left. */
  private static final String INSERT_FILES =
      """
      INSERT INTO media_file
        (id, blob_key, original_filename, content_type, size_bytes, mime_type,
         attributes)
      SELECT kept.id, kept.blob_key, kept.filename,
             CAST(kept.content_type AS media_content_type), kept.size_bytes,
             kept.mime_type, CAST(kept.attributes AS jsonb)
      FROM unnest(?::uuid[], ?::text[], ?::text[], ?::text[], ?::bigint[], ?::text[],
                  ?::text[])
        AS kept(id, blob_key, filename, content_type, size_bytes, mime_type,
                attributes)
      ON CONFLICT (id) DO NOTHING
      """;

  private static final ObjectWriter ATTRIBUTES =
      new ObjectMapper().writerFor(MediaAttributes.class);

  private final JdbcTemplate jdbc;

  public JdbcKeptMediaFiles(JdbcTemplate jdbc) {
    this.jdbc = Objects.requireNonNull(jdbc, "jdbc");
  }

  @Override
  public Set<UUID> keptAmong(Collection<UUID> mediaIds) {
    return Set.copyOf(
        jdbc.query(
            connection -> {
              var statement =
                  connection.prepareStatement(
                      "SELECT id FROM media_file WHERE id = ANY(?::uuid[])");
              statement.setArray(1, connection.createArrayOf(UUID_TYPE, mediaIds.toArray()));
              return statement;
            },
            (row, _) -> row.getObject(1, UUID.class)));
  }

  @Override
  public void keep(List<KeptMediaFile> files, MediaUsage usage) {
    if (files.isEmpty()) {
      return;
    }
    var mediaIds = files.stream().map(KeptMediaFile::id).toArray();
    jdbc.update(
        connection -> {
          var statement = connection.prepareStatement(INSERT_ATTACHMENTS);
          statement.setString(1, MediaAccess.SCOPED.name());
          statement.setString(2, usage.name());
          statement.setArray(3, connection.createArrayOf(UUID_TYPE, mediaIds));
          return statement;
        });
    jdbc.update(
        connection -> {
          var statement = connection.prepareStatement(INSERT_FILES);
          statement.setArray(1, connection.createArrayOf(UUID_TYPE, mediaIds));
          statement.setArray(2, texts(connection, files.stream().map(KeptMediaFile::blobKey)));
          statement.setArray(3, texts(connection, files.stream().map(KeptMediaFile::filename)));
          statement.setArray(
              4, texts(connection, files.stream().map(file -> file.contentType().name())));
          statement.setArray(
              5,
              connection.createArrayOf(
                  BIGINT_TYPE, files.stream().map(KeptMediaFile::sizeBytes).toArray()));
          statement.setArray(6, texts(connection, files.stream().map(KeptMediaFile::mimeType)));
          statement.setArray(
              7, texts(connection, files.stream().map(JdbcKeptMediaFiles::attributesOf)));
          return statement;
        });
  }

  private static Array texts(Connection connection, Stream<String> values) throws SQLException {
    return connection.createArrayOf(TEXT_TYPE, values.toArray());
  }

  /** What the file's row keeps about it, or null when nothing is known. */
  private static String attributesOf(KeptMediaFile file) {
    return file.attributes() == null ? null : ATTRIBUTES.writeValueAsString(file.attributes());
  }
}
